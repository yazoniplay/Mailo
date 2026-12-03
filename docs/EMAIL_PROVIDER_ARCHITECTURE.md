# Mailo email provider architecture

## Decision

Mailo uses a provider-neutral domain model with one server-side adapter per email provider. Product features (priority scoring, summaries, action extraction and inbox views) must not depend directly on Gmail- or Microsoft-specific payloads.

## Provider roadmap

| Provider | Integration | Status | Important constraint |
|---|---|---|---|
| Gmail / Google Workspace | Gmail API + Google OAuth | In development | Restricted Gmail scopes trigger Google verification and may require a security assessment when restricted data is stored or transmitted. |
| Outlook.com / Hotmail / Microsoft 365 | Microsoft Graph + Microsoft identity platform | Planned | Use delegated permissions and least-privilege scopes. |
| Yahoo Mail | Yahoo OAuth2 with IMAP/SMTP where approved | Planned | Yahoo Mail access requires provider approval; do not rely on basic password authentication. |
| iCloud Mail | IMAP/SMTP | Planned | Verify Apple's current credential and account-security requirements before shipping. |
| Proton Mail | Proton Mail Bridge | Special integration | Bridge provides local IMAP/SMTP access for compatible clients. A remote hosted backend cannot directly reach a user's local Bridge without a separate local companion. |
| Fastmail | IMAP/SMTP | Planned | Use supported authentication; do not ask users for their primary account password. |
| Other providers | Configurable IMAP/SMTP | Planned | Detect server capabilities and supported authentication before enabling features. |

## Architecture boundaries

1. Provider adapters own OAuth, provider APIs, IMAP/SMTP, pagination, retries, rate limits and provider-specific actions.
2. Normalization maps provider payloads into NormalizedEmail and stable account/message identifiers.
3. Product services consume normalized data only. AI classification must never parse provider-specific API responses.
4. Persistence stores account ownership, provider identifiers, sync cursors and the minimum message data required for the selected feature set.
5. UI reads Mailo's normalized model and provider catalogue. It never receives provider access or refresh tokens.

## Security requirements

- OAuth authorization-code flow with state validation and PKCE where supported.
- Encrypt provider refresh tokens at rest; never expose tokens in browser bundles, logs, analytics or API responses.
- Request the smallest useful scopes. Start with read-only access where possible; request write/send permissions only when the user enables those features.
- Keep provider credentials in server-only code and secret storage.
- Validate account ownership on every server operation.
- Treat email content as untrusted input. Never follow instructions embedded in emails as system/developer instructions.
- Do not automatically send, permanently delete or bulk-archive messages. Require explicit user configuration and confirmation for consequential actions.
- Support disconnect, token revocation where available, and deletion of Mailo's stored copies.
- Record an auditable action history without logging full message bodies.

## Normalized contract

See lib/email/contracts.ts for provider-neutral message and adapter contracts, and lib/email/providers.ts for the product-facing provider catalogue.

## Implementation order

1. Implement secure account and token storage.
2. Build the Gmail adapter and contract tests.
3. Build the Microsoft Graph adapter and contract tests.
4. Add sync cursor handling, deduplication and retry/backoff.
5. Add Yahoo and standards-based IMAP/SMTP providers.
6. Design a local companion architecture before attempting Proton Bridge support.
7. Add provider capability detection and graceful feature fallbacks.

## Explicit non-goals for the first release

- Claiming every provider has identical features.
- Asking users to paste their primary email passwords into Mailo.
- Running a cloud service that pretends it can access a desktop-only local Proton Bridge.
- Automatically sending or permanently deleting email without clear user control.