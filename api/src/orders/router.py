from typing import Literal
from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload
from starlette.concurrency import run_in_threadpool
from src.auth.models import GuestSession
from src.auth.service import current_guest, require_browser_header
from src.database import get_db
from src.orders.drafts import create_draft, draft_response, draft_responses, owned_draft, save_draft, apply_saved_example
from src.orders.models import Draft, ExtractionAttempt
from src.orders.schemas import CreateDraft, SampleEmail, UpdateDraft, ConfirmDraft, LineValues
from src.orders.confirmation import confirm_draft
from src.orders.service import list_samples
from src.orders.validation import quantity_options
from src.integrations.gemini import available
from src.catalogue.service import workspace_products
from src.orders.extraction import ExtractDraft, extract_draft
from src.orders import jobs

router = APIRouter(prefix="/orders", tags=["orders"])
router.add_api_route("/samples", list_samples, response_model=list[SampleEmail], methods=["GET"])

@router.get("/extraction-config")
def extraction_config():
    return {"enabled": available()}

@router.post("/{draft_id}/extract", dependencies=[Depends(require_browser_header)])
async def extract_order(draft_id: str, payload: ExtractDraft, guest: GuestSession = Depends(current_guest), db: Session = Depends(get_db)):
    if jobs.enabled():
        return draft_response(db, await run_in_threadpool(jobs.start, db, guest.id, draft_id, payload))
    draft = await extract_draft(db, guest.id, draft_id, payload)
    result = draft_response(db, draft)
    attempt = db.get(ExtractionAttempt, str(payload.attempt_id))
    result["requested_attempt"] = {"id": attempt.id, "status": attempt.status, "error": attempt.error}
    return result

@router.post("/{draft_id}/check-extraction", dependencies=[Depends(require_browser_header)])
def check_extraction(draft_id: str, guest: GuestSession = Depends(current_guest), db: Session = Depends(get_db)):
    return draft_response(db, jobs.check(db, owned_draft(db, guest.id, draft_id)))

@router.post("/{draft_id}/cancel-extraction", dependencies=[Depends(require_browser_header)])
def cancel_extraction(draft_id: str, guest: GuestSession = Depends(current_guest), db: Session = Depends(get_db)):
    return draft_response(db, jobs.cancel(db, owned_draft(db, guest.id, draft_id)))

@router.get("")
def list_orders(response: Response, guest: GuestSession = Depends(current_guest), db: Session = Depends(get_db),
                limit: int = Query(default=25, ge=1, le=50), offset: int = Query(default=0, ge=0, le=1000),
                status: Literal["draft", "confirmed"] | None = None):
    response.headers["Cache-Control"] = "no-store"
    query = select(Draft).where(Draft.guest_id == guest.id).options(selectinload(Draft.lines))
    counts = {"draft": 0, "confirmed": 0, **dict(db.execute(
        select(Draft.status, func.count()).where(Draft.guest_id == guest.id).group_by(Draft.status)).tuples().all())}
    if status is not None:
        query = query.where(Draft.status == status)
    drafts = db.scalars(query.order_by(Draft.created_at.desc(), Draft.id).offset(offset).limit(limit)).all()
    return {"items": draft_responses(db, guest.id, drafts), "total": counts[status] if status else sum(counts.values()), "counts": counts}

@router.post("", status_code=201, dependencies=[Depends(require_browser_header)])
def new_order(payload: CreateDraft, guest: GuestSession = Depends(current_guest), db: Session = Depends(get_db)):
    return draft_response(db, create_draft(db, guest.id, payload))

@router.get("/{draft_id}")
def get_order(draft_id: str, response: Response, guest: GuestSession = Depends(current_guest), db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    return draft_response(db, owned_draft(db, guest.id, draft_id))

@router.put("/{draft_id}", dependencies=[Depends(require_browser_header)])
def update_order(draft_id: str, payload: UpdateDraft, guest: GuestSession = Depends(current_guest), db: Session = Depends(get_db)):
    draft = owned_draft(db, guest.id, draft_id)
    return draft_response(db, save_draft(db, draft, payload))

@router.post("/{draft_id}/confirm", dependencies=[Depends(require_browser_header)])
def confirm_order(draft_id: str, payload: ConfirmDraft, guest: GuestSession = Depends(current_guest), db: Session = Depends(get_db)):
    draft = owned_draft(db, guest.id, draft_id)
    confirm_draft(db, draft, payload.version)
    return draft_response(db, draft)


@router.post("/{draft_id}/saved-example", dependencies=[Depends(require_browser_header)])
def saved_example(draft_id: str, payload: ConfirmDraft, guest: GuestSession = Depends(current_guest), db: Session = Depends(get_db)):
    return draft_response(db, apply_saved_example(db, owned_draft(db, guest.id, draft_id), payload.version))


@router.post("/{draft_id}/quantity-options", dependencies=[Depends(require_browser_header)])
def preview_quantity(draft_id: str, payload: LineValues, guest: GuestSession = Depends(current_guest), db: Session = Depends(get_db)):
    owned_draft(db, guest.id, draft_id)
    return {"suggestion": quantity_options(payload, workspace_products(db, guest.id))}
