# Mailo

**Your inbox, intelligently managed.**

Mailo is a multi-provider, AI-assisted email workspace focused on reducing inbox workload through prioritization, clear summaries, action extraction and carefully controlled automation.

## Current status

Mailo currently has a polished, responsive dashboard prototype and the initial provider-neutral email architecture.

- Dashboard overview with unread, priority and reply metrics
- Responsive inbox navigation, search and category filters
- Selectable message preview, star toggles and local focus actions
- Compose and provider-connection preview dialogs
- Provider-neutral email contracts and a provider catalogue for Gmail, Outlook, Yahoo, iCloud, Proton Mail, Fastmail and generic IMAP
- Provider integration and security architecture documentation
- GitHub Actions workflow for TypeScript validation and production builds

**Current implementation:** Gmail OAuth and inbox synchronization are implemented. The inbox includes a full-message reader with authenticated Gmail inline-image delivery, remote HTTPS image support inside a sandboxed frame, and a wider desktop reading column. The inbox now includes a message-first Mailo AI workspace in the selected email panel with multi-message inbox briefings, multi-email summaries, selected-message analysis, priority and follow-up extraction, AI reply drafting, and AI-assisted draft improvement. AI reply drafts are placed in the composer for review; they are never sent automatically. AI requires `GROQ_API_KEY` and the per-user AI processing preference to be enabled in Account → Privacy. Outlook and other providers remain planned.

## Stack

- Next.js 15
- React 19
- TypeScript
- Tailwind CSS
- Lucide icons

## Supabase setup

Mailo's Supabase project is provisioned in the `yazonis second supabase account` workspace in the EU North (Stockholm) region. The initial schema is applied and tracked in `supabase/migrations/`.

- Authenticated user data is protected with Row Level Security.
- Provider credentials live in the non-exposed `private` schema and are encrypted with AES-256-GCM before storage. Server-only RPCs are executable only by `service_role`.
- The browser uses only the Supabase publishable key. Never put a Supabase secret/service-role key in `NEXT_PUBLIC_*` variables or client code.
- AI processing and email-body storage preferences default to off.
- Sign-in uses Supabase email magic links at `/login`; configure the project's Auth email provider and allowed redirect URLs for each deployment origin.

Copy `.env.example` to `.env.local` for local development. The example contains only the project URL and publishable key; those are public client configuration, not server secrets.

## Quality checks

GitHub Actions runs the TypeScript check and production build on pushes to `main`, pull requests and manual workflow dispatches.

```bash
npm install
npm run typecheck
npm run build
```

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Gmail OAuth setup

Configure these server-side environment variables in the deployment: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `MAILO_TOKEN_ENCRYPTION_KEY`, and `SUPABASE_SECRET_KEY`. Generate the encryption key with `openssl rand -base64 32`; never commit real secrets or paste them into chat. In Google Cloud, create an OAuth Web application, enable the Gmail API, and add `https://YOUR_DEPLOYMENT_HOST/api/integrations/gmail/callback` as an authorized redirect URI. Add the deployment origin to Supabase Auth redirect URLs as well. Google may require OAuth consent-screen configuration and app verification for Gmail scopes.

The Gmail integration synchronizes metadata and snippets for up to 50 recent messages and fetches full message bodies only when a user opens a message or explicitly requests AI processing. Full bodies are not persisted by these routes. Inline image attachments are streamed through an authenticated, ownership-checked endpoint; remote HTTPS images may load inside the sandboxed message frame. AI requests are server-side, opt-in, limited to the selected message, and do not store the generated analysis or message body. Configure `GROQ_API_KEY` (and optionally `GROQ_MODEL`) in the deployment environment. The default model is `llama-3.3-70b-versatile`.

## Provider strategy

Mailo uses provider-specific server adapters behind a shared normalized email model. Gmail and Microsoft Graph are API/OAuth integrations; other providers may use approved OAuth plus IMAP/SMTP. Proton Mail requires special handling because Proton Bridge exposes local IMAP/SMTP rather than a standard hosted OAuth API.

See docs/EMAIL_PROVIDER_ARCHITECTURE.md for the provider matrix, constraints, security requirements and implementation order.

## Planned implementation

1. Secure account ownership and encrypted provider-token storage.
2. Gmail adapter and synchronization tests.
3. Microsoft Graph adapter and synchronization tests.
4. Sync cursors, deduplication, retry/backoff and webhook support where available.
5. Yahoo, iCloud, Fastmail and capability-detected IMAP/SMTP providers.
6. A separate local-companion design for Proton Bridge.
7. Add evaluated AI classification, provider-neutral message ranking, translation, calendar-event extraction and richer writing controls.

## Security principles

- Never expose OAuth client secrets or provider tokens in browser code.
- Use least-privilege OAuth scopes and request write permissions only when needed.
- Never collect a user's primary email password.
- Treat email content as untrusted input.
- Require user approval for consequential actions; no automatic sending or permanent deletion by default.
- Support disconnect, token revocation where available, and deletion of Mailo's stored copies.
- Do not use real inbox data in development fixtures.

Repository: https://github.com/yazoniplay/Mailo