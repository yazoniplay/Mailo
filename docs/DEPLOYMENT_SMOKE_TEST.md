# Deployment smoke check

Use this checklist after a production deployment to verify the hosted application without exposing credentials.

- [ ] Vercel reports the production deployment as Ready.
- [ ] The application homepage loads over HTTPS.
- [ ] Sign-in completes and returns to the application.
- [ ] The authenticated session survives a page refresh.
- [ ] Gmail connection completes through the configured OAuth callback.
- [ ] The inbox sync displays the expected account and message metadata.
- [ ] Browser developer tools show no exposed server secrets or unexpected authentication errors.
- [ ] Vercel function logs contain no unhandled errors during the flow.

Record failures with the deployment URL, timestamp, affected route, and sanitized error message. Never include access tokens, client secrets, encryption keys, or message contents in test notes.
