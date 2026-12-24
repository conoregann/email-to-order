---
name: verify
description: "Check a change to Email to Order on SQLite and PostgreSQL and try to break it. Use before calling any code or UI change done, but not for docs alone."
---

1. In a cloud session, install and start what the checks need:

   ```sh
   npm --prefix app ci
   python3 -m venv .venv && .venv/bin/pip install -q -e 'api[dev]'
   service postgresql start
   su postgres -c "psql -c \"alter user postgres password 'postgres'\" -c 'create database email_to_order_test'"
   ```

2. Run the four checks in `AGENTS.md`.
3. For migrations or queries, run the backend tests again on PostgreSQL, with `TEST_DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5432/email_to_order_test`.
4. For interface changes, look at paste, check and confirm at phone and desktop sizes, in light and dark.
5. Try to break it: an email that gives instructions, one with no quantities, the same email twice, a second guest opening the first guest's order, editing a confirmed order.
6. Say what you ran and what it showed. Extraction stays off without a Gemini key, so say that live extraction was not checked.
