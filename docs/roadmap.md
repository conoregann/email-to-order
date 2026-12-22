# Roadmap

The email-to-order workflow is built, tested and [hosted](https://email-to-order.onrender.com). Live AI extraction is off in the hosted demo.

## Hosted demo

- [ ] Confirm that hourly [cleanup](operations.md#expired-workspace-cleanup) runs. Render only cleans up when the service starts.
- [ ] Set up database backups and test a restore.
- [ ] Add uptime and error monitoring.
- [ ] Verify the trusted proxy addresses. Until then, visitors share one address limit.

## Before turning on live extraction

- [ ] Record the Gemini project's request and token limits, and check its billing settings.
- [ ] Lower the application's own limits if the project's are smaller.

## Second release

- [ ] GitHub sign-in.
- [ ] Real confirmation emails through Resend.

Earlier plans and test records are in the [archive](archive).
