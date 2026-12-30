"""Runs the same checks against the commits before and after each improvement.

    .venv/bin/python docs/measurements/measure.py             # every backend check
    .venv/bin/python docs/measurements/measure.py list jobs   # only some
    .venv/bin/python docs/measurements/measure.py interface   # needs npm access and Playwright with Chromium

Uses SQLite, or PostgreSQL when TEST_DATABASE_URL is set. Needs no key. evidence.mjs is run on its own.
"""
import argparse
import asyncio
import hashlib
import hmac
import json
import os
import statistics
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
CHECKS = {  # check: (commit before, commit after)
    "list": ("96588d8^", "96588d8"),
    "visitors": ("f358d96^", "f358d96"),
    "abuse": ("1b5ceb0^", "1b5ceb0"),
    "approvals": ("7eb379f^", "7eb379f"),
    "jobs": ("c36f5b7^", "c36f5b7"),
    "interface": ("c36f5b7", "be974ef"),  # b3c1626^ was half-way through the redesign and never shipped
    "race": (None, "be974ef"),  # confirmation was safe from its first version, so there is no "before"
}
HEADERS = {"X-Requested-With": "EmailToOrder"}
AI_DELAY = 3  # seconds the stand-in for Gemini takes


def make_app(url):
    from alembic import command
    from alembic.config import Config
    from src.main import create_app
    import src
    config = Config(str(Path(src.__file__).parents[1] / "alembic.ini"))
    config.attributes["database_url"] = url
    command.upgrade(config, "head")
    return create_app(db_url=url)


def visitor(app, address=None):
    from fastapi.testclient import TestClient
    return TestClient(app, headers={**HEADERS, **({"CF-Connecting-IP": address} if address else {})})


def lift_limits():
    from src.config import settings
    for name in ("api_address_limit", "api_global_limit", "guest_address_limit", "guest_global_limit"):
        setattr(settings, name, 10**9)


def new_draft(client, sample="straightforward"):
    email = next(item["body"] for item in client.get("/api/orders/samples").json() if item["id"] == sample)
    return client.post("/api/orders", json={"email": email, "sample_id": sample}).json()


def approve(client, draft, skip=None):
    values = draft["values"]
    for field in ("customer_confirmed", "delivery_confirmed"):
        if field in values:
            values[field] = field != skip
    values["delivery_confirmed"] = skip != "delivery_confirmed"
    for line in values["lines"]:
        line["match_confirmed"] = skip != "match_confirmed"
    return client.put(f"/api/orders/{draft['id']}", json={**values, "version": draft["version"]}).json()


def check_list(app):
    """Database statements and time to list orders. The 5 ms delay stands in for a hosted database."""
    from sqlalchemy import event
    lift_limits()
    client = visitor(app)
    client.post("/api/auth/guest")
    count, delay = 0, 0

    @event.listens_for(app.state.engine, "before_cursor_execute")
    def counted(*_):
        nonlocal count
        count += 1
        time.sleep(delay)

    result, made = {}, 0
    for size in (1, 5, 25, 50):
        while made < size:
            new_draft(client)
            made += 1
        count = 0
        assert len(client.get(f"/api/orders?limit={size}").json()["items"]) == size
        result[f"{size} orders: statements"] = count
    for delay in (0, 0.005):
        times = []
        for _ in range(20):
            start = time.perf_counter()
            client.get("/api/orders?limit=25")
            times.append((time.perf_counter() - start) * 1000)
        result[f"25 orders: median ms, {delay * 1000:g} ms per statement"] = round(statistics.median(times), 1)
    return result


def check_visitors(app):
    """Twenty people arrive through one proxy, and each opens a workspace then makes ten requests."""
    from src.config import settings
    if hasattr(settings, "client_address_header"):
        settings.client_address_header = "CF-Connecting-IP"
    opened = served = 0
    for number in range(20):
        client = visitor(app, f"203.0.113.{number}")
        opened += client.post("/api/auth/guest").status_code == 200
        served += sum(client.get("/api/catalogue/products").status_code == 200 for _ in range(10))
    return {"visitors who got a workspace, of 20": opened, "later requests served, of 200": served}


def check_abuse(app):
    """One address sends far more than a person would."""
    client = visitor(app)
    big = client.post("/api/orders", content=b"x" * 5_000_000, headers={"Content-Type": "application/json"}).status_code
    workspaces = 0
    for _ in range(100):
        client.cookies.clear()
        workspaces += client.post("/api/auth/guest").status_code == 200
    served = sum(client.get("/api/orders/samples").status_code == 200 for _ in range(400))
    return {"workspaces opened, of 100 tries": workspaces, "requests served, of 400 more": served, "reply to a 5 MB body": big}


def check_approvals(app):
    """Confirm through the API with one approval missing."""
    lift_limits()
    client = visitor(app)
    client.post("/api/auth/guest")
    result = {}
    for skip in (None, "customer_confirmed", "delivery_confirmed", "match_confirmed"):
        saved = approve(client, new_draft(client), skip)
        reply = client.post(f"/api/orders/{saved['id']}/confirm", json={"version": saved["version"]})
        result[f"confirm without {skip}" if skip else "confirm with every approval"] = reply.status_code
    return result


def fake_gemini(delay=0):
    """Answers for the straightforward sample. Fails first for each email in `failing`."""
    from src.config import settings
    from src.integrations import gemini
    from src.integrations.schemas import Extraction
    settings.gemini_api_key, settings.gemini_model, settings.extraction_enabled = "fake", "fake", True
    facts = Extraction.model_validate({"customer_name": "Harbour Cafe", "customer_email": "orders@harbour.example",
        "delivery_address": "12 Quay Street, Demo Town, Ireland", "delivery_instructions": "", "requested_date_text": "",
        "requested_delivery_date": None, "lines": [{"description": "OAT-1L-06", "explicit_sku": "OAT-1L-06", "quantity": "2", "unit": "case"}]})
    failing = set()

    async def extract(email):
        await asyncio.sleep(delay)
        if email in failing:
            failing.remove(email)
            raise gemini.ExtractionError("provider_error")
        return facts
    gemini.extract = extract
    return failing


def job_service(app, secret):
    """A small stand-in for the job service: one job per key, and another attempt after 409 or 503."""
    jobs = {}

    def work(job, body):
        client = visitor(app)
        for attempt in range(1, 6):
            time.sleep(0.2)
            stamp = str(int(time.time()))
            signature = hmac.new(secret.encode(), f"{stamp}.{job['id']}.{attempt}.".encode() + body, hashlib.sha256).hexdigest()
            reply = client.post("/api/internal/extractions", content=body, headers={"Content-Type": "application/json",
                "Job-Id": job["id"], "Job-Attempt": str(attempt), "Job-Timestamp": stamp, "Job-Signature": f"v1={signature}"})
            if reply.status_code not in (409, 503):
                break
        job["status"] = "succeeded" if reply.status_code == 200 else "dead"

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = self.rfile.read(int(self.headers["Content-Length"]))
            key = self.headers["Idempotency-Key"]
            if key not in jobs:
                jobs[key] = {"id": str(uuid4()), "status": "queued"}
                threading.Thread(target=work, args=(jobs[key], body), daemon=True).start()
            reply = json.dumps(jobs[key]).encode()
            self.send_response(200)
            self.send_header("Content-Length", str(len(reply)))
            self.end_headers()
            self.wfile.write(reply)

        def log_message(self, *_):
            pass
    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_port}"


def check_jobs(app):
    """How long the page waits, and whether one temporary failure needs a person."""
    from src.config import settings
    lift_limits()
    failing = fake_gemini(AI_DELAY)
    if hasattr(settings, "job_service_url"):
        settings.job_service_key = settings.job_signing_secret = "fake"
        settings.job_service_url = job_service(app, "fake")
    client = visitor(app)
    client.post("/api/auth/guest")
    result = {}
    for email in ("AI works", "AI fails once"):
        if email == "AI fails once":
            failing.add(email)
        draft = client.post("/api/orders", json={"email": email}).json()
        start = time.perf_counter()
        client.post(f"/api/orders/{draft['id']}/extract", json={"version": 1, "attempt_id": str(uuid4())})
        result[f"{email}: request held, ms"] = round((time.perf_counter() - start) * 1000)
        # Long enough for the second attempt, with nobody touching the draft.
        while time.perf_counter() - start < 3 * AI_DELAY:
            draft = client.get(f"/api/orders/{draft['id']}").json()
            if draft["extraction_status"] in ("succeeded", "failed"):
                break
            time.sleep(0.1)
        result[f"{email}: ends as"] = draft["extraction_status"]
        result[f"{email}: seconds to end"] = round(time.perf_counter() - start, 1)
    return result


def check_interface(app):
    """Clicks from the first page to a confirmed order, and what a first visit downloads."""
    import uvicorn
    lift_limits()
    fake_gemini()
    server = uvicorn.Server(uvicorn.Config(app, port=0, log_level="error"))
    threading.Thread(target=server.run, daemon=True).start()
    while not server.started:
        time.sleep(0.05)
    port = server.servers[0].sockets[0].getsockname()[1]
    script = Path(__file__).with_name("interface.mjs")
    reply = subprocess.run(["node", script, f"http://127.0.0.1:{port}"], check=True, stdout=subprocess.PIPE, text=True).stdout
    server.should_exit = True
    return json.loads(reply)


def check_race(app):
    """Ten confirmations of one order at the same moment, repeated for 30 orders."""
    from sqlalchemy import func, select
    from src.orders.models import ConfirmedOrder
    lift_limits()
    client = visitor(app)
    client.post("/api/auth/guest")
    numbers, statuses = [], []
    for _ in range(30):
        saved = approve(client, new_draft(client))
        gate = threading.Barrier(10)

        def confirm(_):
            other = visitor(app)
            other.cookies.update(client.cookies)
            gate.wait()
            return other.post(f"/api/orders/{saved['id']}/confirm", json={"version": saved["version"]})
        with ThreadPoolExecutor(10) as pool:
            replies = list(pool.map(confirm, range(10)))
        statuses += [reply.status_code for reply in replies]
        numbers.append({reply.json()["confirmed"]["number"] for reply in replies if reply.status_code == 200})
    with app.state.sessions() as db:
        stored = db.scalar(select(func.count()).select_from(ConfirmedOrder))
    return {"confirm requests": len(statuses), "answered 200": statuses.count(200), "orders approved": len(numbers),
            "orders stored": stored, "orders given two numbers": sum(len(found) != 1 for found in numbers)}


def in_version(commit, folder, *args, **options):
    """Runs this file with that commit's backend."""
    from src.config import Settings
    kept = {name: value for name, value in os.environ.items() if name.lower() not in Settings.model_fields}
    env = {**kept, "PYTHONPATH": str(folder / "api"), "DATABASE_URL": "sqlite://"}
    return subprocess.run([sys.executable, __file__, *args], cwd=folder / "api", env=env, check=True, **options)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("checks", nargs="*", help=", ".join(CHECKS))
    parser.add_argument("--inside", help=argparse.SUPPRESS)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temporary:
        if args.inside:
            from sqlalchemy import create_engine, make_url, text
            url, server = f"sqlite:///{temporary}/orders.db", os.environ.get("TEST_DATABASE_URL")
            if server:
                schema = f"measure_{uuid4().hex}"
                with create_engine(server).begin() as db:
                    db.execute(text(f"CREATE SCHEMA {schema}"))
                url = make_url(server).update_query_dict({"options": f"-csearch_path={schema}"}).render_as_string(hide_password=False)
            try:
                print(json.dumps(globals()[f"check_{args.inside}"](make_app(url))))
            finally:
                if server:
                    with create_engine(server).begin() as db:
                        db.execute(text(f"DROP SCHEMA {schema} CASCADE"))
            return
        for name in args.checks or [name for name in CHECKS if name != "interface"]:
            print(f"\n{name}: {globals()[f'check_{name}'].__doc__.strip()}")
            results = []
            for commit in CHECKS[name]:
                if commit is None:
                    results.append({})
                    continue
                folder = Path(temporary) / f"{name}-{len(results)}"
                subprocess.run(["git", "worktree", "add", "-q", "--detach", folder, commit], cwd=ROOT, check=True)
                try:
                    if name == "interface":
                        for step in (["ci"], ["run", "build"]):
                            subprocess.run(["npm", "--prefix", folder / "app", *step], check=True, stdout=subprocess.DEVNULL)
                    output = in_version(commit, folder, "--inside", name, stdout=subprocess.PIPE, text=True).stdout
                finally:
                    subprocess.run(["git", "worktree", "remove", "--force", folder], cwd=ROOT, check=True)
                results.append(json.loads(output.splitlines()[-1]))
            before, after = results
            for key in after:
                print(f"  {key:<52} {str(before.get(key, '-')):>10} {str(after[key]):>10}")


if __name__ == "__main__":
    main()
