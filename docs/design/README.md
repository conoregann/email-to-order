# Design

An order desk has one question about every value: **where did this come from?** The design answers it with a line.

![The review screen](review.png)

## Threads

Each order value is joined by a thread to the exact words in the email. Point at a row and its words light up. Point at the words and their row does.

- **Tied:** the words are in the email, and the row quotes them.
- **Added by you:** staff typed or chose it.
- **Not found in the email:** a suggestion has no source. This is how an invented address gets caught.
- **Loose end:** something is missing or unclear, and the order cannot be confirmed.

The search for the words is ordinary text matching in [evidence.ts](../../app/src/lib/evidence.ts). The model takes no part, so it cannot vouch for itself. Matching can still be wrong, for example when the same number appears beside a product for another reason, so a person approves every value.

It works in reverse too. Select words in the email to add a product, an address or a delivery note, and they arrive already tied.

## What was wrong before

| Problem | Now |
| --- | --- |
| The first screen was three cards of zeros. Starting an order took another page and a menu. | The first screen asks "What did the customer send?" and opens a sample in one click. |
| Review was four closed panels in a fixed order, so the order was never visible as a whole. | The whole order is on one sheet. Approve in any order. |
| A clean sample took 9 clicks from the first screen to a confirmed order. | It takes 5. |
| Staff compared the email with the form by eye. | Threads and quotes show the source of each value. |
| An unclear email was a dead end. | Each loose end offers its likely answers, and the app writes a reply that asks the customer. |
| Approvals lived in the browser and vanished on reload. Samples arrived partly approved. | The server stores and requires every approval. |
| Changes needed a Save button. | Changes save themselves, including when you leave the page. |
| Green, purple and orange cards meant nothing. | Two colours, each with one meaning. |

## Direction

Quiet, exact and a little futuristic. The interface is ink on paper, and the threads are the only decoration. It shares its restraint with two earlier projects: large tight type, fine lines, few controls and colour kept for the work. It does not borrow their typefaces, square buttons or floating bars.

**Colour** comes from an airmail envelope.

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--words` | `#2347d9` | `#8da6ff` | The customer's own words, and approval of them |
| `--loose` | `#c4203b` | `#ff8795` | Loose ends and errors |
| `--ink` | `#10151c` | `#edf1f6` | Text and the main button |
| `--soft` | `#525d6b` | `#a0acba` | Supporting text |
| `--paper` | `#ffffff` | `#171d26` | The order |
| `--letter` | `#f5f7fa` | `#11161e` | The email |
| `--ground` | `#e8ecf1` | `#0b0f15` | The desk |

**Type** is Funnel Display for names and totals, and Funnel Sans for everything else. Both are served by the app.

## Rules

1. Blue and red keep their one meaning. Never use them for decoration, and never use colour alone: a word or shape says the same thing.
2. One filled button at a time, on the row that needs you next.
3. Movement answers an action. A thread draws itself when its row becomes active. Nothing else moves on its own, and reduced motion turns it off.
4. Say what to do next in plain words. "Only 8 cases in stock. Send 8 cases, or ask the customer."
5. Everything works by keyboard. Approving moves to the next row, and holding Enter does nothing.
6. On a phone the email stays at the top, and quotes replace the threads.

## Screens

| First screen | Confirmed |
| --- | --- |
| ![The first screen](desk.png) | ![A confirmed order with every thread tied](confirmed.png) |

## Concepts

These are drawings, not features. They use the app's real styles.

**Connected inbox.** Emails arrive by themselves and sort by whether they need a decision.

![Connected inbox concept](inbox.png)

**The day in threads.** One picture of every email and the order it became.

![The day in threads concept](day-in-threads.png)

**One decision at a time.** A phone version for people away from a desk.

![Phone concept](phone.png)

The [use cases](../use-cases.md) show the pattern beyond orders. To redraw these, run `npm --prefix app ci`, serve the repository root on your own machine and open [concepts.html](concepts.html).
