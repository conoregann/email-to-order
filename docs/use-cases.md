# Use cases

Orders are one example of a wider pattern: **someone writes in plain language, and a person has to turn it into a record they can stand behind.**

![Repairs, bills and bookings using the same pattern](design/other-desks.png)

## Where it fits

| Desk | Email becomes | Checked against | Typical question |
| --- | --- | --- | --- |
| Wholesale orders (built) | Order | Customers, catalogue, stock | Which oat milk? |
| Property repairs | Work order | Tenancies, contractors | No access time |
| Supplier bills | Approved bill | Purchase orders, suppliers | New bank details |
| Bookings | Held booking | Tables, rooms, opening hours | No time given |
| Returns | Return request | Past orders, returns policy | Which item? |
| Trade quotes | Draft quote | Price list, site details | Missing measurements |

It fits best when mistakes cost money, the facts are short, and there is a trusted list to check against. It fits poorly when the email needs judgement rather than facts, such as a complaint, or when the sender could fill in a form instead.

Health, legal and hiring emails need much stronger privacy and review rules than this demo has. Do not start there.

## What carries over

| Stays the same | Changes for each desk |
| --- | --- |
| The original email, kept unchanged | The fields to find |
| Evidence, and lines to it | The lists to match against |
| Approve, edit and ask the customer | The checks before confirming |
| The confirmed record, which cannot change | What confirming does next |
| Workspaces, limits and background extraction | Names and wording |

In the code, the changing parts are the extraction schema in [schemas.py](../api/src/integrations/schemas.py), matching in [matching.py](../api/src/integrations/matching.py), checks in [validation.py](../api/src/orders/validation.py) and the rows in [describe.ts](../app/src/lib/describe.ts).

## How to grow it

1. **Finish one desk.** Connect a real inbox and send real confirmations for wholesale orders.
2. **Copy, don't generalise.** Build a second desk, such as repairs, as its own module beside orders.
3. **Then share.** With two working desks, move what is truly identical into one place. Doing it sooner means guessing.
4. **Widen the input.** Add PDF orders, then photos and voice notes. Each needs its own form of evidence: a region of a page, or a moment in a recording.
5. **Connect the output.** Send confirmed records to accounting, stock or booking systems, with a safe retry.

## What to measure

- Time from opening an email to confirming it.
- The share of suggested values that staff change.
- The share of values with no source in the email.
- Orders corrected after confirmation. This is the number that matters most.
