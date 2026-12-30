# Email to Order

Turn a customer's email into an order you can trust. A line joins every value to the words it came from.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/design/review-dark.png">
  <img src="docs/design/review.png" alt="A customer email beside its order. Lines join each order value to the words in the email.">
</picture>

**[Try the demo](https://email-to-order.onrender.com)** (it can take a minute to wake up)

1. **Paste** an email, or try an example.
2. **Check** each value, and answer or ask the customer any questions.
3. **Confirm** the order.

The app never guesses silently. A value with no source in the email says so, a person approves each one, and the server checks everything again before confirming.

This is a demo with a fictional distributor and simulated stock. No emails are sent. Use fictional data only.

## Run locally

You need Node.js 22.12+ and Python 3.12+. From the repository root on macOS or Linux:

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

## Learn more

| Read | To learn |
| --- | --- |
| [Design](docs/design/README.md) | Why it looks and works this way, and concept screens |
| [Use cases](docs/use-cases.md) | How the same idea fits other work |
| [Results](docs/results.md) | What each main change improved, with before and after tests |
| [Improvements](docs/improvements.md) | What got better, and what should be next |
| [Development](docs/development.md) | Settings, optional Gemini extraction and tests |
| [Operations](docs/operations.md) | Hosting, limits and cleanup |
| [Roadmap](docs/roadmap.md) | What is left to do |

React and TypeScript in `app`, FastAPI in `api`, on SQLite or PostgreSQL. [Security](SECURITY.md) · [MIT licence](LICENSE)
