# Operations

Deployment and maintenance notes. For local setup, see the [README](../README.md).

## Portfolio hosting

The root `render.yaml` configures a free Render web service that serves the built React app and FastAPI under one HTTPS URL. In Render, create a Blueprint from this repository's `master` branch. Supply `DATABASE_URL` from a persistent PostgreSQL provider such as Neon, with TLS enabled (`sslmode=require`); keep the connection string in Render's environment settings. Do not use Render's ephemeral local filesystem for the public database or its 30-day free database for a lasting portfolio demo.

The build installs both applications. Each start runs migrations and removes expired workspaces before serving requests. HTTPS-only workspace cookies are enabled. Gemini extraction needs `GEMINI_API_KEY` in Render's environment settings. Without it, visitors can use the fictional examples and manual entry. Set `CLIENT_ADDRESS_HEADER` too, or all visitors [share one address limit](#public-access-safeguards). Configure the hourly cleanup described below against the same database before launch.

Render's free service sleeps after 15 minutes without traffic and can take about a minute to wake. After deploying, check `/api/health`, open a deep link, and complete the sample-email-to-confirmed-order flow in a fresh browser session. Copy the service's actual HTTPS URL to the GitHub repository's About → Website field and use that URL for the portfolio's **Open app** link.

## Background extraction

With `JOB_SERVICE_URL`, `JOB_SERVICE_KEY` and `JOB_SIGNING_SECRET` set, the page returns at once and a separate job service runs the extraction. It calls `POST /api/internal/extractions` with a signed request, and tries again after a temporary failure.

- The job holds only a draft ID and a request ID. The email never leaves this app's database, except to go to Gemini.
- A repeated request never calls Gemini twice for the same attempt, and never changes a draft that already has its result.
- Each new attempt after a temporary failure does call Gemini, and counts towards the workspace and daily limits.
- Staff can stop waiting and fill in the order by hand. A result that arrives later is ignored.
- While a draft is waiting, the page also asks the job service if the job has given up.

| Reply | When | What the job service does |
|---|---|---|
| `200` | Extracted, no longer needed, refused by Gemini, unusable output or a limit was reached | Finishes the job. The draft shows the reason |
| `409` | An attempt is still running | Tries again |
| `503` | Gemini timed out or is unavailable | Tries again |
| `401`, `422` | Wrong signature, or extraction is switched off | Marks the job dead, for the operator to fix |

To turn it off, remove `JOB_SERVICE_URL` and restart. Drafts that are still waiting can be stopped from their page.

## Public-access safeguards

Run migrations before starting an updated server (`.venv/bin/python -m alembic -c api/alembic.ini upgrade head`). Public limits are persisted in the database and shared across workers and restarts:

- API bodies are capped at 128 KiB before JSON parsing, including streamed requests and incorrect Content-Length headers (HTTP 413).
- All API requests, including failed and oversized requests, share a 1,200/minute global budget and a 120/minute client-address budget (HTTP 429 with Retry-After).
- New workspaces are limited to 5/hour per client address and 100/hour globally. Reusing a valid workspace does not consume a creation slot.
- Storage is capped at 1,000 retained workspaces, including expired workspaces, and 100 orders, 100 added customers and 100 added products per workspace (HTTP 409). Orders include both drafts and confirmed orders. Built-in catalogue entries and customers do not count.
- Order history returns `{items, total, counts}` with `limit` (default 25, maximum 50), `offset` (maximum 1,000), and optional `status=draft|confirmed`. The UI paginates and filters on the server.

These ceilings can be lowered in `.env`. Database transactions serialize concurrent reservations. Rate windows start with their first request; expired rate buckets are pruned on subsequent requests. Clearing cookies does not reset address or global budgets, and rotating addresses cannot bypass global budgets or the storage ceiling. Existing records are preserved when a ceiling is reached; schedule the cleanup command below to reclaim expired storage. Limits do not retroactively remove records from an existing database that already exceeds them.

Address budgets use the connection's address. Behind a proxy, that is the proxy's address, so its visitors would share one budget. Set `CLIENT_ADDRESS_HEADER` to the header that holds the visitor's address, but only if visitors can't choose its value. On Render this is `CF-Connecting-IP`: Render sends all traffic through Cloudflare, which refused requests carrying their own copy of it when tested on 24 December 2026. Never use `X-Forwarded-For`, as visitors can add to it.

Pages are sent with a content security policy that allows only the app's own scripts, styles and fonts, and no framing. Update `PAGE_HEADERS` in `api/src/main.py` before adding an outside service to the page.

## Expired workspace cleanup

After running migrations, run this command from the repository root using the same environment and database as the API:

```sh
cd api && ../.venv/bin/python -m src.cleanup
```

It deletes guests whose 24-hour workspace lifetime has ended, with their drafts, draft lines, confirmed orders, added customers and added products. Active workspaces are preserved. Extraction usage remains until both its rolling 24-hour guest window and UTC daily accounting window end, and its provider timeout has passed. Attempts belonging to active workspaces remain for retry idempotency. Deleting a workspace never refunds AI allowance or resets public rate budgets.

Each run prints JSON deletion counts after committing. Failures roll back the transaction and exit nonzero. Repeated or overlapping runs are safe: cleanup uses the same database locks as storage checks and AI reservations. No API server needs to be running.

On a continuously running deployment host, install an hourly cron entry with `crontab -e` as the API's service user (replace `/srv/email-to-order` with the absolute checkout path):

```cron
17 * * * * cd /srv/email-to-order/api && /srv/email-to-order/.venv/bin/python -m src.cleanup >> /srv/email-to-order/.local/cleanup.log 2>&1
```

Create the `.local` directory first and ensure the service user can write it. The command loads the root `.env`; if the API receives `DATABASE_URL` from its service environment instead, supply that same environment to cron. Monitor nonzero exits and rotate `cleanup.log` with the host's log rotation. Hourly cleanup normally removes expired workspaces within an hour; after downtime the next run catches up. This schedule must be installed on the deployment host; repository CI only runs tests against disposable databases.
