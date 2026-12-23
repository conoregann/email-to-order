# Design

An email becomes an order you can trust, in three steps: **paste, check, confirm**. Each step is one page, and each page is named after its step.

![Checking an order](review.png)

## The idea

Staff ask one question about every value: **where did this come from?** A line joins the value to the exact words in the email. Point at a row and its words light up.

- **In the email:** the row quotes the words.
- **Added by you:** staff typed or chose it.
- **Not found in the email:** a suggestion has no source. This is how an invented address gets caught.

The search is ordinary text matching in [evidence.ts](../../app/src/lib/evidence.ts). The model takes no part, so it cannot vouch for itself. Matching can still be wrong, for example when the same number appears beside a product for another reason, so a person approves every value.

It works in reverse too. Select words in the email to add a product, an address or a delivery note.

## Words

One word for each thing, everywhere.

| Word | Meaning |
| --- | --- |
| Question | Something is missing or unclear, so the order cannot be confirmed |
| To approve | The value is ready for a person to check |
| Approved | A person agreed, and the server keeps it |
| Confirmed | The order is final and cannot change |

## Rules

1. **Lines join an email to its order, side by side, and nothing else.** They run between lines of text, never through them. On a phone, quotes replace them.
2. **Who, what, where.** The order reads customer, products, delivery. Most emails do too, so the lines rarely cross.
3. **Blue is the customer's words. Red is a question.** Neither is decoration, and a word always says the same thing.
4. **One filled button, on the next step.**
5. **Say it once.** If a value matches the email exactly, the row says "In the email" and does not repeat it.
6. **Everything works by keyboard.** Approving moves to the next row, and holding Enter does nothing.
7. **Movement answers an action.** Reduced motion turns it off.

## Look

Ink on paper, with lines as the only ornament. It shares its restraint with two earlier projects: tight type, fine rules, few controls and colour kept for the work.

**Type** is Geist throughout, served by the app.

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--words` | `#2347d9` | `#8da6ff` | The customer's words, and approval of them |
| `--ask` | `#c4203b` | `#ff8795` | Questions and errors |
| `--ink` | `#10151c` | `#edf1f6` | Text and the main button |
| `--soft` | `#525d6b` | `#a0acba` | Supporting text |
| `--paper` | `#ffffff` | `#171d26` | The order |
| `--letter` | `#f5f7fa` | `#11161e` | The email |
| `--ground` | `#e8ecf1` | `#0b0f15` | The page |

## Screens

| Paste | Confirm |
| --- | --- |
| ![Pasting an email](desk.png) | ![A confirmed order](confirmed.png) |

## What was wrong before

| Problem | Now |
| --- | --- |
| The first screen was three cards of zeros. | The first screen takes the email. |
| Review was four closed panels in a fixed order. | The whole order is on one sheet. Approve in any order. |
| A clean sample took 9 clicks to confirm. | It takes 5. |
| Staff compared the email with the form by eye. | Lines and quotes show the source of each value. |
| An unclear email was a dead end. | Each question offers its likely answers, or an email that asks the customer. |
| Approvals lived in the browser and vanished on reload. | The server stores and requires every approval. |

## Concepts

These are drawings, not features.

**Connected inbox.** Emails arrive by themselves, sorted by whether they have a question.

![Connected inbox concept](inbox.png)

**One value at a time.** A phone version for people away from a desk.

![Phone concept](phone.png)

The [use cases](../use-cases.md) show the same idea beyond orders.
