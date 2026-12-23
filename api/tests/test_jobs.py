import asyncio
import hashlib
import hmac
import json
import time
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from uuid import uuid4
import httpx
import pytest
from sqlalchemy import func, select
from src.config import settings
from src.integrations import gemini
from src.integrations.schemas import Extraction
from src.orders import jobs
from src.orders.models import Draft, DraftLine, ExtractionAttempt
from test_drafts import HEADERS, save
from test_extraction import blank, extract, provider  # noqa: F401
from test_gemini import FACTS, enabled  # noqa: F401

SECRET = "test-signing-secret"


class FakeService:
    """Keeps one job for each idempotency key, like the real service."""
    def __init__(self):
        self.jobs = {}
        self.calls = 0
        self.lose = 0  # replies to lose after saving the job
        self.down = False

    def post(self, url, *, headers, json, timeout):
        self.calls += 1
        request = httpx.Request("POST", url)
        assert url == "https://jobs.test/v1/jobs"
        assert headers["Authorization"] == "Bearer test-key"
        if self.down:
            raise httpx.ConnectError("down", request=request)
        job = self.jobs.setdefault(headers["Idempotency-Key"], {"id": str(uuid4()), "status": "queued", "body": json})
        if self.lose:
            self.lose -= 1
            raise httpx.ReadTimeout("lost", request=request)
        return httpx.Response(200, json={"id": job["id"], "status": job["status"]}, request=request)

    @property
    def job(self):
        return list(self.jobs.values())[-1]


@pytest.fixture
def service(monkeypatch, provider):  # noqa: F811
    fake = FakeService()
    monkeypatch.setattr(settings, "job_service_url", "https://jobs.test")
    monkeypatch.setattr(settings, "job_service_key", "test-key")
    monkeypatch.setattr(settings, "job_signing_secret", SECRET)
    monkeypatch.setattr(jobs.httpx, "post", fake.post)
    return fake


def run(client, job, attempt=1, *, secret=SECRET, age=0, signed_as=None):
    body = json.dumps(job["body"])
    timestamp = int(time.time()) - age
    signature = hmac.new(secret.encode(), f"{timestamp}.{job['id']}.{signed_as or attempt}.{body}".encode(), hashlib.sha256)
    return client.post("/api/internal/extractions", content=body, headers={"Content-Type": "application/json",
        "Job-Id": job["id"], "Job-Attempt": str(attempt), "Job-Timestamp": str(timestamp),
        "Job-Signature": "v1=" + signature.hexdigest()})


def action(guest, draft, name):
    return guest.post(f"/api/orders/{draft['id']}/{name}", headers=HEADERS).json()


def read(guest, draft):
    return guest.get(f"/api/orders/{draft['id']}").json()


def test_returns_at_once_and_repeats_extract_only_once(guest, service, provider, app):  # noqa: F811
    draft = blank(guest)
    request_id = str(uuid4())
    queued = extract(guest, draft, request_id)
    assert queued.status_code == 200, queued.text
    assert queued.json()["extraction_status"] == "queued"
    provider.assert_not_called()
    # The email itself is never sent to the job service.
    assert service.job["body"] == {"kind": "order.extract", "payload": {"draft_id": draft["id"], "request_id": request_id}}
    assert extract(guest, draft, request_id).json() == queued.json()
    assert len(service.jobs) == 1

    for attempt in (1, 1, 2):
        reply = run(guest, service.job, attempt)
        assert (reply.status_code, reply.json()) == (200, {"result": "succeeded"})
    assert provider.await_count == 1
    done = read(guest, draft)
    assert done["extraction_status"] == "succeeded"
    assert done["version"] == 2
    with app.state.sessions() as db:
        assert db.scalar(select(func.count()).select_from(DraftLine)) == 1


def test_signature_is_required(guest, service, provider, monkeypatch):  # noqa: F811
    extract(guest, blank(guest))
    assert run(guest, service.job, secret="wrong").status_code == 401
    assert run(guest, service.job, age=600).status_code == 401
    assert run(guest, service.job, attempt=2, signed_as=1).status_code == 401
    monkeypatch.setattr(settings, "job_signing_secret", "")
    assert run(guest, service.job, secret="").status_code == 401
    provider.assert_not_called()


def test_temporary_failure_waits_for_the_next_attempt(guest, service, provider):  # noqa: F811
    provider.side_effect = gemini.ExtractionError("provider_error")
    draft = blank(guest)
    extract(guest, draft)
    assert run(guest, service.job, 1).status_code == 503
    assert read(guest, draft)["extraction_status"] == "queued"
    provider.side_effect = None
    assert run(guest, service.job, 2).status_code == 200
    assert read(guest, draft)["extraction_status"] == "succeeded"
    assert provider.await_count == 2


def test_final_failures_finish_the_job_and_show_why(guest, service, provider, monkeypatch):  # noqa: F811
    provider.side_effect = gemini.ExtractionError("refused")
    draft = blank(guest)
    extract(guest, draft)
    assert run(guest, service.job).json() == {"result": "refused"}
    assert read(guest, draft)["extraction_error"] == "refused"
    # Staff can ask again, which is a new job.
    provider.side_effect = None
    assert extract(guest, draft).json()["extraction_status"] == "queued"
    assert len(service.jobs) == 2
    monkeypatch.setattr(settings, "extraction_guest_limit", 1)
    assert run(guest, service.job).json() == {"result": "guest_limit"}
    assert read(guest, draft)["extraction_error"] == "guest_limit"
    monkeypatch.setattr(settings, "extraction_enabled", False)
    assert run(guest, service.job, 2).status_code == 422
    assert provider.await_count == 1


def test_lost_reply_is_submitted_again(guest, service):
    service.lose = 1
    assert extract(guest, blank(guest)).json()["extraction_status"] == "queued"
    assert (service.calls, len(service.jobs)) == (2, 1)


def test_job_from_a_failed_submission_is_out_of_date(guest, service, provider):  # noqa: F811
    service.lose = 2
    draft = blank(guest)
    failed = extract(guest, draft).json()
    assert (failed["extraction_status"], failed["extraction_error"]) == ("failed", "not_started")
    assert run(guest, service.job).json() == {"result": "no longer needed"}
    provider.assert_not_called()
    assert extract(guest, draft).json()["extraction_status"] == "queued"


def test_check_finds_a_job_that_used_up_its_attempts(guest, service, provider):  # noqa: F811
    provider.side_effect = gemini.ExtractionError("timeout")
    draft = blank(guest)
    extract(guest, draft)
    run(guest, service.job)
    assert action(guest, draft, "check-extraction")["extraction_status"] == "queued"
    service.down = True
    assert action(guest, draft, "check-extraction")["extraction_status"] == "queued"
    service.down = False
    service.job["status"] = "dead"
    dead = action(guest, draft, "check-extraction")
    assert (dead["extraction_status"], dead["extraction_error"]) == ("failed", "timeout")
    # An operator can still retry the dead job.
    provider.side_effect = None
    assert run(guest, service.job, 9).status_code == 200
    assert read(guest, draft)["extraction_status"] == "succeeded"


@pytest.mark.parametrize("change", ["cancel", "edit", "delete"])
def test_changed_draft_no_longer_needs_the_job(guest, service, provider, app, change):  # noqa: F811
    draft = blank(guest)
    extract(guest, draft)
    if change == "cancel":
        assert action(guest, draft, "cancel-extraction")["extraction_status"] == "not_started"
    elif change == "edit":
        save(guest, draft, delivery_address="Staff wins")
    else:
        with app.state.sessions() as db:
            db.delete(db.get(Draft, draft["id"]))
            db.commit()
    assert run(guest, service.job).json() == {"result": "no longer needed"}
    provider.assert_not_called()
    if change == "edit":
        assert read(guest, draft)["extraction_status"] == "failed"


def test_repeat_while_running_waits_and_cancel_discards(guest, service, provider):  # noqa: F811
    started, release = Event(), Event()
    async def slow(email):
        started.set()
        await asyncio.to_thread(release.wait, 5)
        return Extraction(**FACTS)
    provider.side_effect = slow
    draft = blank(guest)
    extract(guest, draft)
    with ThreadPoolExecutor(max_workers=1) as pool:
        first = pool.submit(run, guest, service.job, 1)
        assert started.wait(5)
        assert run(guest, service.job, 1).status_code == 409
        assert run(guest, service.job, 2).json() == {"detail": "Still running"}
        assert action(guest, draft, "cancel-extraction")["extraction_status"] == "not_started"
        release.set()
        assert first.result(timeout=10).json() == {"result": "discarded"}
    assert provider.await_count == 1
    after = read(guest, draft)
    assert (after["extraction_status"], after["values"]) == ("not_started", draft["values"])


def test_abandoned_attempt_is_tried_again(guest, service, provider, app):  # noqa: F811
    draft = blank(guest)
    extract(guest, draft)
    with app.state.sessions() as db:
        row = db.get(Draft, draft["id"])
        row.extraction_status, row.extraction_attempt_id = "running", str(uuid4())
        db.add(ExtractionAttempt(id=row.extraction_attempt_id, draft_id=row.id, guest_id=row.guest_id,
                                 started_at=int(time.time()) - 100, expires_at=0, status="running"))
        db.commit()
    assert read(guest, draft)["extraction_status"] == "queued"
    assert run(guest, service.job, 2).status_code == 200
    assert provider.await_count == 1
