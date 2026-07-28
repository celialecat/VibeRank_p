---
name: testing-viberank
description: How to run, seed and end-to-end test the VibeRank Next.js app (UI routes plus the bearer-token API authorisation layer).
---

# Testing VibeRank

## Services

- **Postgres**: Docker container `viberank-pg` (`docker start viberank-pg`). `.env` already points `DATABASE_URL` at it. Migrations: `npx prisma migrate deploy`; seed: `npx prisma db seed` (creates assessments `seed-vibe-assessment`, `seed-judge-assessment`, `seed-os-assessment`).
- **Dev UI**: `npm run dev` → http://localhost:3000. In development the API auth guards are *inactive* (`secret()` returns null unless `NODE_ENV=production`), so API authorisation can only be tested against a production build.

## Production build gotcha

`npm run build` fails with `Cannot find module for page: /ai-judge` / `Failed to collect page data` if a `next dev` server is running against the same `.next` directory. Either stop the dev server first, or build in a separate copy so you can keep the dev UI up:

```bash
mkdir -p /tmp/vr-prod && tar --exclude=./node_modules --exclude=./.next --exclude=./.git -cf - . | tar xf - -C /tmp/vr-prod
ln -sfn "$PWD/node_modules" /tmp/vr-prod/node_modules
cd /tmp/vr-prod && npx next build
```

Before starting a server on a port, check nothing is already listening — a stale `next start` from an earlier session will silently keep serving with *different* secrets, which looks like a broken employer token (403 with a token you believe is correct). Verify with `tr '\0' '\n' < /proc/<pid>/environ | grep VIBERANK`.

## API authorisation layer (`src/server/auth.ts`)

Two principals; both secrets must be ≥16 chars or production routes return `500 auth_misconfigured` (fail closed).

```bash
NODE_ENV=production VIBERANK_EMPLOYER_TOKEN=<32+ chars> VIBERANK_SESSION_SECRET=<32+ chars> npx next start -p 3100
# and, for the fail-closed case, a second instance with both secrets unset:
NODE_ENV=production npx next start -p 3101
```

- Employer: `Authorization: Bearer $VIBERANK_EMPLOYER_TOKEN`. Required by `POST /api/assessment`, `GET/PUT /api/assessment/config`, `GET /api/telemetry`, `GET/POST /api/judge/report`.
- Candidate: per-session token returned as `candidateToken` by `POST /api/assessment`, equal to `base64url(HMAC-SHA256(VIBERANK_SESSION_SECRET, "session:<sessionId>"))` — recompute it locally to prove the derivation rather than trusting the returned value.
- Create a session: `POST /api/assessment {"assessmentId":"seed-judge-assessment","candidateEmail":"a@b.co"}` → 201. Create two to test cross-session isolation (candidate A's token must 403 on session B).
- Correct body shapes. `/api/judge`, `/api/agent` and `/api/telemetry` authorise on `sessionId` *before* validating the rest of the body (`parseJsonBodyForSession`), so an unauthorised call returns `403` whatever the payload; `422 invalid_body` on those routes means the credentials were accepted and only the shape is wrong (a body with no `sessionId` at all is the one exception — nothing to authorise on, so `422`):
  - `/api/telemetry`: `{"sessionId":…,"events":[{"type":"AGENT_PROMPT","payload":{}}]}` (types in `src/generated/prisma/enums.ts`) → 202
  - `/api/judge`: `{"sessionId":…,"message":"…"}`
  - `/api/agent`: `{"sessionId":…,"messages":[{"role":"user","content":"…"}]}`

## UI paths worth testing

- Floating pill nav (`src/components/layout/top-nav.tsx`): pill links only at `lg`+; below that a hamburger (`aria-label="Open menu"`) opens a panel with all 5 routes. Narrow the window with `wmctrl -r :ACTIVE: -e 0,40,0,440,900` (and re-maximize with `wmctrl -r :ACTIVE: -b add,maximized_vert,maximized_horz`).
- `/ai-judge` (`src/components/judge/judge-workspace.tsx`) is **front-end mocked**: scripted replies, difficulty +7 per sent message (cap 96) and −9 per hint (floor 20). "Run hidden tests" has no handler.
- `/settings` (`src/components/settings/employer-settings.tsx`): model radios, tool switches and the severity slider feed a live "Effective policy" JSON pane — the strongest signal that state binding works. "Save configuration" is a no-op (no API call).

## Devin Secrets Needed

None for the UI or the auth layer. An LLM provider key (`OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `DEEPSEEK_API_KEY`) is required before `/api/agent`, `/api/judge` or `POST /api/judge/report` can return anything but `400 missing_provider_key`; the sandbox path additionally needs `SANDBOX_PROVIDER`/`E2B_API_KEY` or a Docker socket.
