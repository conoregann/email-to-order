"""Runs extraction through the job service: submits jobs, and handles its signed requests."""
import hashlib
import hmac
import logging
import time
from uuid import UUID, uuid5
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import update
from sqlalchemy.orm import Session
from src.config import settings
from src.database import get_db
from src.integrations import gemini
from src.orders.drafts import owned_draft
from src.orders.extraction import TEMPORARY, ExtractDraft, expire_attempt, extract_draft
from src.orders.models import Draft, ExtractionAttempt

log = logging.getLogger(__name__)
router = APIRouter(prefix="/internal", include_in_schema=False)
KIND = "order.extract"
MAX_CLOCK_DIFFERENCE = 300  # seconds


class Payload(BaseModel):
    draft_id: UUID
    request_id: UUID


class ExtractionJob(BaseModel):
    kind: str
    payload: Payload


def enabled() -> bool:
    return bool(settings.job_service_url and settings.job_service_key and settings.job_signing_secret)


def submit(draft_id: str, request_id: str) -> dict:
    """Submitting the same request again returns its existing job, so a lost reply is safe to repeat."""
    response = httpx.post(f"{settings.job_service_url}/v1/jobs", timeout=5,
                          headers={"Authorization": f"Bearer {settings.job_service_key}",
                                   "Idempotency-Key": f"extract:{draft_id}:{request_id}"},
                          json={"kind": KIND, "payload": {"draft_id": draft_id, "request_id": request_id}})
    response.raise_for_status()
    return response.json()


def move(db: Session, draft_id: str, request_id: str, statuses: tuple, **values) -> bool:
    """Changes the extraction only if it still belongs to this request."""
    changed = db.execute(update(Draft).where(Draft.id == draft_id, Draft.extraction_request_id == request_id,
        Draft.extraction_status.in_(statuses)).values(**values), execution_options={"synchronize_session": False})
    db.commit()
    return changed.rowcount == 1


def start(db: Session, guest_id: str, draft_id: str, payload: ExtractDraft) -> Draft:
    draft = owned_draft(db, guest_id, draft_id)
    expire_attempt(db, draft)
    request_id = str(payload.attempt_id)
    if draft.extraction_request_id == request_id:
        return draft
    if not gemini.available():
        raise HTTPException(503, {"code": "unavailable", "message": gemini.MESSAGES["unavailable"]})
    changed = db.execute(update(Draft).where(Draft.id == draft.id, Draft.version == payload.version, Draft.version == 1,
        Draft.status == "draft", Draft.source == "manual", Draft.extraction_status.in_(("not_started", "failed"))).values(
            extraction_status="queued", extraction_request_id=request_id, extraction_error=None),
        execution_options={"synchronize_session": False})
    db.commit()
    if changed.rowcount != 1:
        raise HTTPException(409, "Extraction requires an unchanged manual draft. Reload and review this draft.")
    for last in (False, True):
        try:
            submit(draft.id, request_id)
            break
        except httpx.HTTPError as error:
            log.warning("job not submitted: %s", error)
            if last:
                # The job may exist after all. Clearing the request makes it out of date.
                move(db, draft.id, request_id, ("queued",), extraction_status="failed",
                     extraction_request_id=None, extraction_error="not_started")
    db.refresh(draft)
    return draft


def check(db: Session, draft: Draft) -> Draft:
    """A job that used up its attempts makes no final request, so ask what became of it."""
    expire_attempt(db, draft)
    if draft.extraction_status == "queued" and enabled():
        request_id = draft.extraction_request_id
        db.commit()
        try:
            status = submit(draft.id, request_id)["status"]
        except httpx.HTTPError:
            return draft
        if status in ("dead", "succeeded"):
            move(db, draft.id, request_id, ("queued",), extraction_status="failed",
                 extraction_error=draft.extraction_error or "provider_error")
        db.refresh(draft)
    return draft


def cancel(db: Session, draft: Draft) -> Draft:
    db.execute(update(Draft).where(Draft.id == draft.id, Draft.extraction_status.in_(("queued", "running"))).values(
        extraction_status="not_started", extraction_request_id=None, extraction_error=None),
        execution_options={"synchronize_session": False})
    db.commit()
    db.refresh(draft)
    return draft


async def signed_body(request: Request) -> bytes:
    body = await request.body()
    timestamp, job_id, attempt, signature = (request.headers.get(name, "") for name in
                                             ("Job-Timestamp", "Job-Id", "Job-Attempt", "Job-Signature"))
    message = f"{timestamp}.{job_id}.{attempt}.".encode() + body
    expected = "v1=" + hmac.new(settings.job_signing_secret.encode(), message, hashlib.sha256).hexdigest()
    if not settings.job_signing_secret or not hmac.compare_digest(expected.encode(), signature.encode()):
        raise HTTPException(401, "Wrong signature")
    if abs(time.time() - int(timestamp)) > MAX_CLOCK_DIFFERENCE:
        raise HTTPException(401, "Old signature")
    return body


@router.post("/extractions")
async def run(request: Request, body: bytes = Depends(signed_body), db: Session = Depends(get_db)):
    """2xx finishes the job, 409 and 5xx make it try again, and other replies mark it dead."""
    job = ExtractionJob.model_validate_json(body)
    if job.kind != KIND:
        raise HTTPException(422, "Unknown kind of job")
    draft_id, request_id = str(job.payload.draft_id), str(job.payload.request_id)
    draft = db.get(Draft, draft_id)
    if draft is None or draft.extraction_request_id != request_id:
        return {"result": "no longer needed"}
    if draft.extraction_status == "succeeded":
        return {"result": "succeeded"}
    if draft.version != 1 or draft.status != "draft":
        move(db, draft_id, request_id, ("queued",), extraction_status="failed", extraction_error="discarded")
        return {"result": "no longer needed"}

    expire_attempt(db, draft)
    if draft.extraction_status == "running":
        raise HTTPException(409, "Still running")

    # The job service numbers each attempt, so only a true repeat gets the same ID.
    attempt_id = uuid5(UUID(request.headers["Job-Id"]), request.headers["Job-Attempt"])
    try:
        await extract_draft(db, draft.guest_id, draft_id, ExtractDraft(version=1, attempt_id=attempt_id), request_id)
    except HTTPException as error:
        if not isinstance(error.detail, dict):
            raise
        code = error.detail["code"]
        move(db, draft_id, request_id, ("queued",), extraction_status="failed", extraction_error=code)
        if code == "unavailable":
            raise HTTPException(422, code) from None
        return {"result": code}
    attempt = db.get(ExtractionAttempt, str(attempt_id))
    if attempt.error in TEMPORARY:
        raise HTTPException(503, attempt.error)
    return {"result": attempt.error or "succeeded"}
