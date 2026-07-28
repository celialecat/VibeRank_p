# Deploying VibeRank

What is ready, what has to be provisioned, and the exact steps. Read the blockers first:
two of them cannot be resolved from the repository.

## Blockers before a public deployment

| # | Blocker | Who can resolve it |
| --- | --- | --- |
| 1 | **Hosting + managed PostgreSQL.** No provider chosen, no production `DATABASE_URL`. | you (account owner) |
| 2 | **LLM credentials.** Both the Vibe Agent and the AI Judge are real model calls; with no key every assessment route 502s. | you (billing) |
| 3 | **Sandbox host.** `SANDBOX_PROVIDER=DOCKER` needs a Docker socket, which serverless platforms (Vercel/Netlify) do not provide. Either an E2B API key or a VM/ECS runner. | you |
| 4 | **No identity system.** The bearer-token layer below protects the API, but there are no user accounts, no SSO, no per-user RBAC, and the employer token is shared org-wide. Fine for a pilot with one customer; not fine for onboarding a second. | product decision |
| 5 | GitHub/GitLab token for `ENTERPRISE_RAW`, if that mode is used. | you |

Nothing in items 1–3 and 5 is code work: they are accounts and secrets. Item 4 is a
deliberate scope decision documented below.

## Architecture constraint that decides the hosting

Candidate code **never** runs in the Next.js process — it runs in an ephemeral
container/microVM per session (`src/server/sandbox/`). That splits the deploy in two:

- **Web + API** — Next.js. Serverless-friendly, *except* the routes that provision a
  sandbox (`POST /api/assessment`, `POST /api/assessment/[id]/submit`, `maxDuration = 300`).
- **Sandbox runtime** — needs either E2B (managed Firecracker, works from serverless) or a
  Docker daemon on a machine you control.

Two viable shapes:

| | Web/API | Sandbox | Notes |
| --- | --- | --- | --- |
| **A — fastest** | Vercel | E2B (`SANDBOX_PROVIDER=E2B`) | no infra to run; E2B billed per session |
| **B — cheapest at volume** | a VM (Fly/Railway/EC2) running `next start` | local Docker on the same host | one box, `docker.sock` mounted; you own the isolation posture |

Shape A is the one to pick for a pilot: `SANDBOX_PROVIDER=DOCKER` on Vercel cannot work.

## Environment variables

Required in production — the API **refuses to serve** if the two auth secrets are missing
or shorter than 16 chars (a missing secret is a 500, never an open endpoint):

```bash
DATABASE_URL=postgresql://…            # managed Postgres, with ?sslmode=require
VIBERANK_EMPLOYER_TOKEN=$(openssl rand -base64 32)
VIBERANK_SESSION_SECRET=$(openssl rand -base64 32)
```

Then at least one model provider (`OPENAI_API_KEY` / `ANTHROPIC_API_KEY` /
`DEEPSEEK_API_KEY` — whichever models the employer config allowlists), the sandbox block
(`SANDBOX_PROVIDER`, `E2B_API_KEY` or the Docker host, `SANDBOX_IMAGE`), and optionally
`GIT_INSTALLATION_TOKEN`. Full list with comments in `.env.example`.

## API authorisation model

`src/server/auth.ts`. Two principals, opposite privileges:

- **Employer** — `Authorization: Bearer $VIBERANK_EMPLOYER_TOKEN`. Creates sessions, reads
  employer config, derived telemetry and the hidden judge report.
- **Candidate** — a per-session token, `HMAC-SHA256(VIBERANK_SESSION_SECRET, sessionId)`,
  returned as `candidateToken` by `POST /api/assessment` and handed to that one candidate.
  It authorises the agent, judge, telemetry-ingest and submit routes **for that session
  only**. It is derived, not stored: no migration, and rotating the secret invalidates
  every outstanding link at once.

| route | employer | candidate (own session) |
| --- | --- | --- |
| `POST /api/assessment` | yes | no |
| `GET /api/assessment` | yes | yes |
| `GET/PUT /api/assessment/config` | yes | no |
| `POST /api/assessment/[id]/submit` | yes | yes |
| `POST /api/agent`, `POST /api/judge` | yes | yes |
| `POST /api/telemetry` | yes | yes |
| `GET /api/telemetry` (derived scores) | yes | **no** |
| `GET/POST /api/judge/report` (hidden report) | yes | **no** |

Verified against a production build (`next start`, `NODE_ENV=production`):

```
GET  /api/judge/report        no credentials          → 403
GET  /api/assessment/config   no credentials          → 403
GET  /api/telemetry           no credentials          → 403
GET  /api/judge/report        wrong token             → 403
POST /api/assessment          no employer token       → 403
GET  /api/judge/report        employer token          → 404 (authorised, absent)
GET  /api/assessment?A        candidate A's token     → 200
GET  /api/assessment?B        candidate A's token     → 403
GET  /api/judge/report?A      candidate A's token     → 403
POST /api/telemetry (A)       candidate A's token     → 202
POST /api/telemetry (B)       candidate A's token     → 403
POST /api/judge     (B)       candidate A's token     → 403
```

**What this is not:** no user accounts, no login UI, no SSO, no refresh/expiry beyond the
session's own `expiresAt`, and the employer token is shared across an organisation — so it
cannot distinguish two recruiters or be revoked per person. Replace it with NextAuth /
Clerk / WorkOS plus per-org RBAC before a second customer.

## Steps

```bash
# 1. database
psql "$DATABASE_URL" -c 'select 1'
npx prisma migrate deploy          # 2 migrations
npx prisma db seed                 # optional: demo org, employer config, 3 assessments

# 2. build
npm ci && npm run lint && npx tsc --noEmit && npm test && npm run build

# 3. sandbox image (shape B only; skip on E2B)
docker build -t viberank/sandbox:node20 docker/sandbox

# 4. deploy, then smoke-test with the checks in the table above
```

`prisma migrate deploy` is the only DDL path — never `db push` against production.

## Smoke test after deploying

1. `GET /` returns 200 and the dashboard renders.
2. `GET /api/judge/report?sessionId=x` **without** a token returns 403. If it returns 404
   or 200, the secrets are not set and the deployment is leaking employer data — roll back.
3. `POST /api/assessment` with the employer token returns 201 and a `candidateToken`.
4. `POST /api/agent` with that token streams tokens (proves the LLM credential).
5. `POST /api/assessment/[id]/submit` returns diff + hidden-test results (proves the
   sandbox), and the container is gone afterwards (`docker ps -a`, or the E2B dashboard).

Steps 4 and 5 are the ones that need credentials; they have **not** been run against a
production environment yet.

## Not verified in production

Everything below was exercised locally (Docker + local Postgres) and never against a
deployed environment: sandbox lifecycle under concurrency, E2B adapter against the real
E2B API (only the Docker adapter has been run), LLM streaming with a paid key, migrations
against a managed Postgres, and cold-start latency on `maxDuration = 300` routes.
