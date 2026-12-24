# Roadmap

The email-to-order workflow is built, tested and [hosted](https://email-to-order.onrender.com). Live AI extraction is on in the hosted demo, with a limit of 25 a day.

[Improvements](improvements.md) explains what is worth doing and why. [Use cases](use-cases.md) looks further ahead.

## Hosted demo

- [ ] Confirm that hourly [cleanup](operations.md#expired-workspace-cleanup) runs. Render only cleans up when the service starts.
- [ ] Set up database backups and test a restore.
- [ ] Add uptime and error monitoring.
- [x] Set `CLIENT_ADDRESS_HEADER` in Render and confirm that visitors have [separate limits](operations.md#public-access-safeguards). Confirmed on 24 December 2026.

## Live extraction

- [ ] Record the Gemini project's request and token limits, and check its billing settings.
- [ ] Lower the application's own limits if the project's are smaller.
- [x] Set `EXTRACTION_ENABLED` to `true` in `render.yaml`.

## Second release

- [ ] Browser test from sample to confirmed order.
- [ ] Known facts filled in without AI.
- [ ] GitHub sign-in.
- [ ] Real confirmation emails through Resend.

Earlier plans and test records are in the [archive](archive).
