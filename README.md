# Mailo

**Your inbox, intelligently managed.**

Mailo is an AI-assisted email workspace focused on reducing inbox workload through prioritization, clear summaries, action extraction and carefully controlled automation.

## Current status

The repository currently contains the first Next.js application scaffold and an interactive dashboard prototype.

- Responsive inbox workspace
- Search across sample messages
- Category filters
- Selectable email preview
- Clearly labeled sample data
- Initial visual design system

**Important:** The current dashboard uses fictional sample messages. Gmail is not connected yet, and no email is being read, sent, archived or deleted.

## Stack

- Next.js 15
- React 19
- TypeScript
- Tailwind CSS
- Lucide icons

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Planned implementation

1. Establish authentication and secure account ownership.
2. Add Gmail OAuth with the narrowest practical scopes.
3. Synchronize messages through a server-side integration.
4. Add explainable classification, priority ranking and thread summaries.
5. Extract tasks and reply-needed signals.
6. Introduce user-approved actions before any automation.

## Security principles

- Never expose OAuth client secrets or provider tokens in browser code.
- Keep provider tokens server-side and encrypted at rest.
- Request only the permissions required for each feature.
- Do not send messages or permanently delete email automatically.
- Make every automated action reviewable and reversible where possible.
- Do not use real inbox data in development fixtures.

## Project

Repository: https://github.com/yazoniplay/Mailo
