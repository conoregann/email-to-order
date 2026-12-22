# Email to Order

Turn customer emails into order drafts. Check the details, fix any issues and confirm the order.

**[Try the demo](https://email-to-order.onrender.com)** (it can take a minute to wake up)

![Reviewing an order draft beside the original email](docs/screenshots/review-desktop.png)

1. Paste an email or choose a sample.
2. Review the draft beside the original email.
3. Fix anything that is missing or unclear.
4. Confirm the order.

The app never guesses silently: uncertain products, quantities and addresses need approval, and the backend checks every order again before it is confirmed.

This is a demo for a fictional distributor. Stock is simulated and no emails are sent. Use fictional data only.

## Run locally

Requires Node.js 22.12+ and Python 3.12+. On macOS or Linux, from the repository root:

```sh
cp .env.example .env
python3 -m venv .venv
.venv/bin/python -m pip install -e './api[dev]'
.venv/bin/python -m alembic -c api/alembic.ini upgrade head
npm --prefix app ci
npm --prefix app run build
cd api
../.venv/bin/python -m uvicorn src.main:app --host 127.0.0.1 --port 8000 --no-proxy-headers
```

Open [127.0.0.1:8000](http://127.0.0.1:8000). It uses SQLite and needs no AI key.

## Configuration

Settings live in `.env`. [Development](docs/development.md#configuration) covers PostgreSQL and optional Gemini extraction, which is off by default.

## Structure

| Path | Contents |
| --- | --- |
| `app` | React and TypeScript interface |
| `api` | FastAPI backend, migrations and tests |
| `docs` | Guides, roadmap and archive |

## Documentation

| Read | To learn |
| --- | --- |
| [Development](docs/development.md) | Settings, AI setup and tests |
| [Operations](docs/operations.md) | Hosting, limits and cleanup |
| [Roadmap](docs/roadmap.md) | What is left to do |

[Security](SECURITY.md) · [MIT licence](LICENSE)
