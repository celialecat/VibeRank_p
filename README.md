# VibeRank

Next-generation technical assessment for the AI era: a B2B SaaS platform that evaluates
**Vibe Coding** (how a candidate pilots an AI agent inside a real codebase) and
**mathematical / algorithmic reasoning** through an adaptive **AI Judge**.

The repository contains the front-end (dashboard + the three candidate zones + the
employer settings panel) and the backend: Prisma/PostgreSQL persistence, the
assessment and telemetry APIs, ephemeral sandboxes (Docker or E2B) for the four
repository ingestion modes, the telemetry analyzer and the two streaming LLM
endpoints (Vibe Agent and AI Judge).

## Stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 15 (App Router, React 19, TypeScript) |
| Styling | Tailwind CSS 3 with a token-based monochrome dark theme (metallic headings, glossy pills, bento cards) |
| Motion | Framer Motion (spotlight cards, layout transitions, staggered reveals) |
| Icons | Lucide (no emoji as icons) |
| Design system | Monochrome dark (pure black surfaces, white halos), Inter + JetBrains Mono, tokens in `src/app/globals.css` |
| Database | PostgreSQL via Prisma 7 (`prisma-client` generator + `@prisma/adapter-pg`) |
| Sandboxing | Docker (`dockerode`) or E2B microVMs, one ephemeral sandbox per session |
| LLM | Vercel AI SDK (`streamText` / `generateObject`) behind an allowlisted model gateway |
| Git | Octokit for commit-pinned clones, `simple-git` for the curated-repo importer |
| Tests | Vitest (`npm test`) |

## Screens

| Route | Content |
| --- | --- |
| `/` | Candidate dashboard: headline KPIs, the three zones, last-session telemetry, workspace activity |
| `/vibe-coding` | Zone 01 — the four repository ingestion modes, exercises per mode, all 9 tracked signals, sandbox tiers |
| `/ai-judge` | Zone 02 — interactive examiner workspace (problem + chat + editor + live signals), problem-bank sourcing, hidden report axes |
| `/learning` | Zone 03 — courses, labs, drills and the three 1-to-1 AI tutors |
| `/settings` | Employer panel — assistant model, allowed tools, judge severity, hint budget, effective policy preview |

The dashboard can be used immediately in demo mode. When Docker/E2B and the LLM
keys are configured, the same screens call the live assessment, sandbox, agent and
judge endpoints.

## Getting started

### 1. Install

```bash
npm install
cp .env.example .env
```

### 2. Configure `.env`

For the simplest local demo, keep the default `DATABASE_URL` from
`.env.example` and add only the model key you want to use for AI Judge / Vibe
Agent calls:

```bash
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/viberank?schema=public"

# Pick at least one provider, depending on the model selected in Settings.
OPENAI_API_KEY=""
ANTHROPIC_API_KEY=""
DEEPSEEK_API_KEY=""
GOOGLE_API_KEY=""                 # or GOOGLE_GENERATIVE_AI_API_KEY
```

For local development without real auth, `VIBERANK_EMPLOYER_TOKEN` and
`VIBERANK_SESSION_SECRET` may stay empty. In production they are required:

```bash
VIBERANK_EMPLOYER_TOKEN="$(openssl rand -base64 32)"
VIBERANK_SESSION_SECRET="$(openssl rand -base64 32)"
```

Sandboxing is optional for the visual/demo flow, but required for real
vibe-coding runs:

```bash
SANDBOX_PROVIDER="DOCKER"          # local/self-hosted
SANDBOX_IMAGE="viberank/sandbox:node20"

# Or use E2B instead:
SANDBOX_PROVIDER="E2B"
E2B_API_KEY="..."
SANDBOX_E2B_TEMPLATE="base"
```

Private GitHub/GitLab repository ingestion also needs a server-side token:

```bash
GIT_INSTALLATION_TOKEN=""
```

Never commit `.env`.

### 3. Start PostgreSQL and seed data

If you already have PostgreSQL running, just make `DATABASE_URL` point to it.
Otherwise:

```bash
docker run -d --name viberank-pg -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=viberank -p 5432:5432 postgres:16-alpine

npm run db:migrate
npm run db:seed
```

The seed creates:

- an example organization and employer config;
- one curated Vibe Coding assessment;
- one AI Judge assessment and problem.

### 4. Run the app

```bash
npm run dev
```

Open `http://localhost:3000`.

Useful paths:

- `/` — candidate dashboard.
- `/vibe-coding` — click **Launch**. If Docker/E2B is not configured, the app
  automatically opens a local demo workspace instead of failing.
- `/vibe-coding/run?demo=osl-fastify-leak` — direct demo workspace for the
  websocket reconnect memory-leak exercise.
- `/ai-judge` — starts an AI Judge session and streams answers from `/api/judge`
  when an LLM key is configured.
- `/settings` — configure model, tools and judge severity.

### 5. Enable real sandbox runs

The demo workspace does not execute candidate code. For real Vibe Coding
assessment sessions, install/start Docker and build the sandbox image:

```bash
docker build -t viberank/sandbox:node20 docker/sandbox
```

Then keep:

```bash
SANDBOX_PROVIDER="DOCKER"
SANDBOX_IMAGE="viberank/sandbox:node20"
```

Now **Launch** will create a real session through `POST /api/assessment`, seed
the repository in an isolated container, and open `/vibe-coding/run?session=...`.

### 6. Check the project

```bash
npm test
npm run lint
npx tsc --noEmit
npm run build
```

Node 22 is used in development. `next/font` fetches Inter and JetBrains Mono at
build time, so the first build needs network access. If `npm run build` fails on
macOS with a Next SWC code-signature error, reinstall dependencies
(`rm -rf node_modules package-lock.json && npm install`) before building again.

## Repository layout

```
src/app/                 App Router routes (one folder per zone)
src/components/layout/   Shell: sidebar, topbar, ambient background
src/components/ui/       Primitives: bento card, spotlight card, badge, button, meter, counter, marquee
src/components/vibe/     Repository-mode explorer (4 ingestion modes)
src/components/judge/    AI Judge workspace (chat + editor + live signals)
src/components/settings/ Employer configuration panel
src/lib/data.ts          Mock domain data for the dashboard views
src/lib/prisma.ts        Lazy Prisma singleton (pg driver adapter)
src/lib/env.ts           Zod-validated server environment
src/app/api/             assessment, telemetry, agent and judge routes
src/server/assessment/   Session lifecycle: provisioning, policy, submission, scoring
src/server/sandbox/      Sandbox abstraction + Docker and E2B adapters
src/server/repo/         Octokit clone, curated importer, sanitization pipeline
src/server/telemetry/    TelemetryAnalyzer (turnarounds, context efficiency, diff size…)
src/server/llm/          Model gateway (allowlist, timeouts) and system prompts
prisma/                  Schema, migrations, seed
docker/sandbox/          Image for the ephemeral execution containers
docs/                    Architecture write-ups
```

## API

| Route | Purpose |
| --- | --- |
| `POST /api/assessment` | Create a session; provisions the sandbox and ingests the repository for vibe-coding assessments |
| `GET /api/assessment?sessionId=` | Candidate-safe session view (status, deadline, effective policy) |
| `GET`/`PUT` `/api/assessment/config` | Employer panel: model, allowed tools, judge severity, budgets |
| `POST /api/assessment/:id/submit` | Final diff, hidden tests inside the sandbox, scoring, teardown |
| `POST`/`GET` `/api/telemetry` | Raw event ingest (clamped timestamps) and derived metrics |
| `POST /api/agent` | Vibe Agent stream (`streamText`), token budget and turnaround accounting |
| `POST /api/judge` | Adaptive examiner stream, transcript persisted in PostgreSQL |
| `POST`/`GET` `/api/judge/report` | Hidden employer report (logic score /100, complexity, rigor, communication) |

Security boundaries: candidate code never runs in the Node process; sandboxes run
non-root with dropped capabilities and no egress (the network is granted only for
the clone step of the git-based modes, then revoked); private tokens stay
server-side and never reach a prompt; sanitized snapshots are secret-scanned
before and after the LLM pass.

## Documentation

- [`docs/sandboxing-architecture.md`](docs/sandboxing-architecture.md) — isolation tiers,
  the four repository ingestion modes, telemetry collection points, the AI Judge
  engine and the data model sketch.
- [`docs/deployment.md`](docs/deployment.md) — the API authorisation model, the required
  production environment, the hosting shapes the sandbox constraint allows, and the
  blockers that need accounts rather than code.
- [`docs/problem-sourcing-audit.md`](docs/problem-sourcing-audit.md) — the inspected
  problem-generation branches and the first real mutation-sabotage mission wired into
  the app.

## Roadmap

1. ~~Next.js + Tailwind + Framer Motion scaffold and the visual dashboard~~
2. ~~Prisma/PostgreSQL schema: employers, test configurations, sessions, telemetry, transcripts~~
3. ~~AI Judge engine on the Vercel AI SDK with streaming turns and a hidden employer report~~
4. ~~Sandbox orchestration (Docker + E2B adapters) and a model gateway with token accounting~~
5. ~~Authorisation: employer bearer token + per-session candidate token (`src/server/auth.ts`)~~
   — a real identity system (accounts, SSO, per-user RBAC) is still missing
6. Wire every dashboard exercise card onto its own real assessment
7. Curated corpus at scale: OSS issue mining, planted-flaw generation, GitLab support
