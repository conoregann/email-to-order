# Improvements

What the December 2026 redesign changed, and what is worth doing next.

## Done

| Area | Change | Result |
| --- | --- | --- |
| Speed | The order list loads customers, products and confirmations once | 109 database queries down to 13 for 25 orders |
| Speed | Six interface libraries removed, native menus used | App script 30% smaller (133 to 93 kB compressed). With the new font, a first visit is 9% smaller |
| Speed | Built files are cached by the browser | Repeat visits skip the download |
| Speed | Checks return with each save | No separate request to preview a quantity |
| Safety | The server requires approval of the customer as well as the address and products | No approval can be skipped by calling the API |
| Safety | Suggestions with no source in the email are flagged | Invented values stand out |
| Safety | A content security policy blocks outside scripts and framing | Injected scripts and clickjacking are harder |
| Safety | Router and Vite updated | Clears three advisories reported by `npm audit` |
| Flow | One first screen, one review sheet, saving as you go | 9 clicks down to 5 for a clear example, and 8 down to 6 for a clear pasted email |

Counts were measured on SQLite with the built-in samples. [Results](results.md) has the method, and before and after tests of more changes. A hosted database gains more, because each query is also a network trip.

## Next

In order of value for the effort.

### Security

1. **Turn on GitHub secret scanning, push protection and Dependabot.** They are free for public repositories and are currently off.
2. **Offer private vulnerability reporting** on GitHub in place of a public contact issue.
3. **Sign in** before any real customer data is used. A guest cookie is right for a demo and nothing more.

### Efficiency

1. **Move the shared rate limit out of one database row.** Every API request locks it, so requests queue behind each other. Separate address and global rows, or a limit at the proxy, would remove the queue.
2. **Send a summary to the order list.** It still receives every full email and extraction.
3. **Remove two unused routes.** The app no longer calls `quantity-options` or `saved-example`.

### Flow

1. **Read known facts without AI.** Exact product codes, saved addresses and customer emails can be found by plain search, which would fill most of a pasted order when Gemini is off.
2. **Remember choices.** If a customer always means Barista when they write "oat milk", suggest it first and say why.
3. **Reopen with the answer.** Paste the customer's reply into the same order, and keep both emails as sources.
4. **Correct a confirmed order** by creating a linked replacement, so the original record stays unchanged.

### Confidence

1. **Browser test in CI** for the path from sample to confirmed order.
2. **Extraction score.** Keep 30 to 50 fictional emails with known answers and measure each change to the prompt or model against them.
3. **Error and uptime monitoring** for the hosted demo.

## Leave out

- A chat window. The email and the order are already the conversation.
- Automatic confirmation. The point is that a person stands behind each order.
- A confidence percentage. The quoted words are better evidence than a score the model gives itself.
- A dashboard of charts before there are real orders to learn from.
