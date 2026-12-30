# Results

What each main improvement changed, measured by running the old and new versions through the same check on 30 December 2026.

These are controlled tests with fictional data. The demo has no real customers, so nothing here claims time saved, orders handled or AI accuracy.

| Problem | Measure | Before | After | Change |
| --- | --- | ---: | ---: | --- |
| Listing orders got slower with every order | Database statements for 25 orders | 109 | 13 | `96588d8` |
| | The same for 50 orders | 209 | 13 | |
| | Response time for 25 orders, with a simulated 5 ms database delay | 650 ms | 93 ms | |
| Everyone behind the host's proxy shared one limit | Visitors who could open a workspace, of 20 | 5 | 20 | `f358d96` |
| The page waited for the AI, and one failure needed a person | Time the request was held, with a simulated 3 second AI call | 3.0 s | about 0.1 s | `c36f5b7` |
| | Draft after one temporary AI failure | Failed | Extracted on the second attempt | |
| One visitor could use up the demo | Workspaces one address could open, of 100 tries | 100 | 5 | `1b5ceb0` |
| The API could confirm an order whose customer nobody had approved | Approvals that could be skipped, of 3 | 1 | 0 | `7eb379f` |
| Checking an order took too many steps | Clicks to confirm a clear pasted email | 8 | 6 | `75ca3d9` |
| | Clicks to confirm a clear example | 9 | 5 | |
| The page was heavy | Script, compressed | 132 kB | 92 kB | `75ca3d9` |
| | Script, styles and fonts together | 138 kB | 126 kB | |

## Checked, with no earlier version to compare

- **Double confirmation.** Ten people confirmed the same order at once, for 30 orders, on SQLite and PostgreSQL. All 300 requests succeeded and exactly 30 orders were stored.
- **Invented values.** Wrong details were put into the five examples. The review page's "not found in the email" warning caught all 45 customers, all 46 addresses, all 14 products with invented wording and 494 of 495 quantities. It raised no false warnings on the 19 right values.

## What the numbers do not show

- Background extraction does not make the AI faster. The result arrives slightly later (3.4 s, not 3.1 s), but the page is free and a failure retries itself. The test used a stand-in for both Gemini and the job service.
- Fewer clicks is not the same as less time. No one has been timed.
- The script is 30% smaller, but the redesign added a font, so a first visit downloads 9% less.
- The warning only checks that words are in the email, not that they mean the chosen product. It missed all 14 cases where the wording was right and the catalogue product was wrong. If the AI invents a product code beside unrecognised wording, the app suggests that product with no warning. A person must still approve it.

## Run it again

After the [local setup](../README.md#run-locally), from the repository root:

```sh
.venv/bin/python docs/measurements/measure.py
.venv/bin/python docs/measurements/measure.py interface
node --experimental-strip-types docs/measurements/evidence.mjs
```

The first command checks out each pair of versions in a temporary folder and takes about a minute. Name a check to run it alone, such as `measure.py list`. The second counts clicks and download size, and needs npm access and Playwright with Chromium. Set `TEST_DATABASE_URL` to use PostgreSQL. Counts are the same each time, and times vary by computer.
