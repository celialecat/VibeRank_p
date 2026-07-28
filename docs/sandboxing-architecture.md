# VibeRank — sandboxing & evaluation architecture

Written as the deliverable for step 5 of the MVP plan (architecture report for the four
repository ingestion modes), extended with the telemetry pipeline, the AI Judge engine and
the data model that the next PRs will implement.

---

## 1. Threat model

Three parties must be protected from each other:

| Party | Must not be able to |
| --- | --- |
| Candidate | Reach the host, other sessions, employer secrets, hidden tests, or the reference solution |
| Employer | Leak proprietary code to candidates (Ad-Hoc mode) or have its tokens exposed |
| Platform | Be used as free compute (crypto mining, egress abuse) or leak one employer's corpus to another |

Consequences that drive every decision below: **untrusted code executes in a disposable
isolate**, **secrets never enter the isolate**, and **all model traffic is proxied** so it can
be metered, scanned and constrained.

## 2. Two isolation tiers

### Tier A — WebContainer (in-browser)

- Runs Node/TypeScript exercises in the candidate's own tab (WASM sandbox).
- Boot time ≈ 1 s, zero server cost, no host escape surface, no egress except the
  package-registry proxy.
- Limitations: JS/TS only, no native toolchains, no GPU. Used for front-end and pure-JS tracks.

### Tier B — Firecracker microVM (server-side)

- One microVM per session: 1 vCPU / 2 GB / 8 GB overlay, read-only base rootfs, overlay
  discarded at teardown, hard wall-clock kill.
- Needed for Python, notebooks, Terraform, Go, and anything requiring native builds.
- Egress is denied by default; an L7 proxy allows only the package mirror, the model
  gateway, and (if the employer enables the browser tool) an allow-listed documentation set.
- The candidate reaches it through a WebSocket-attached IDE (editor + terminal + diff view);
  the VM never serves public traffic itself.

Both tiers expose the **same session protocol** (`files`, `exec`, `diff`, `agent`), so the
candidate UI, the telemetry collector and the scoring rubric are tier-agnostic.

### Model gateway (shared by both tiers)

Every agent call goes through the gateway, which is where the product's real value is
captured:

1. resolves the employer's chosen model and licence/key (candidate never sees a key);
2. enforces the allowed-tool list server-side (blocking a tool in the UI is not enough);
3. counts prompt/completion tokens and records every prompt, tool call and diff;
4. runs secret/PII scanning on outbound payloads — a candidate pasting an API key or
   confidential file is recorded as a security incident, not silently allowed;
5. optionally injects **planted hallucinations** (a fabricated helper API, a silent logic
   change in a large diff) to measure whether the candidate audits before accepting.

## 3. The four repository ingestion modes

| Mode | Source of truth | How it gets in | Isolation | Scoring ground truth |
| --- | --- | --- | --- | --- |
| **Open Source** | Public GitHub repo | Shallow clone of a pinned commit from the platform mirror (never the live default branch) | Tier A or B, egress limited to the registry | The historical fixing commit, or the flaw the platform re-injected into a fork |
| **Enterprise Raw** | Employer's private repo | GitHub/GitLab App installation; the long-lived credential stays in the vault and is exchanged for a short-lived, read-only, single-repo token at session start | Tier B, dedicated microVM, no egress except the gateway | Employer-supplied acceptance tests + reviewer rubric |
| **Platform-Curated** | VibeRank-authored repo | Versioned template repository cloned per session | Tier A for JS tracks, Tier B otherwise | Machine-checkable rubric shipped with the repo: hidden tests, security assertions, architecture invariants |
| **Enterprise Ad-Hoc (Sanitized)** | Employer's code, obfuscated | Upload or one-off clone → sanitization pipeline → immutable exercise artifact | Tier B; the original is deleted after the artifact is produced | Tests carried over from the original, rewritten against the renamed API |

### Why pinned commits and forks

An exercise must be reproducible and comparable across candidates. Cloning a moving branch
would change the task between two candidates, and would let a candidate read the upstream
fix. Every Open Source exercise therefore lives as a **fork pinned at `base_sha`**, with the
fix commit and its tests stored separately as the grading oracle.

### Building the Open Source corpus

1. **Harvest** — GitHub GraphQL crawl over permissively licensed repos above a popularity
   and activity threshold; keep repos whose test suite runs green in a clean container.
2. **Mine real issues** — pair `(bug report, fixing commit, tests touched)` triples from
   closed issues; the fixing commit becomes the oracle, the parent commit the starting state.
3. **Inject synthetic flaws** — for repos without usable history, apply a mutation catalogue
   (path traversal, missing authz check, off-by-one in pagination, unbounded resource growth,
   secret committed to the repo) as a patch on the fork. Each mutation carries the assertion
   that proves it is fixed.
4. **Validate** — the exercise is only published if the reference solution passes the hidden
   tests and the unpatched state fails them, in a clean sandbox, twice.

### Sanitization pipeline (Ad-Hoc mode)

```
clone → 1. static strip → 2. LLM rename → 3. logic simplification → 4. verification → artifact
```

1. **Static strip** — detect and remove secrets, credentials, endpoints, customer data
   (regex + entropy + `gitleaks`-style rules) and drop non-source assets.
2. **LLM rename** — rewrite identifiers, comments, docstrings and domain vocabulary through
   a consistent mapping (a project-wide symbol table, so cross-file references stay valid).
3. **Logic simplification** — collapse proprietary algorithms into behaviourally similar
   stand-ins while preserving module boundaries, call graph shape and the bug being tested.
4. **Verification** — the sanitized snapshot must still build and still fail the target
   tests; a diff report plus a leak scan is produced for **human sign-off** before the
   exercise can be assigned. Sanitization is never trusted blindly.

## 4. Telemetry: the nine signals

Collected in the session harness (editor + gateway + sandbox), stored as an append-only
event log, then aggregated per session.

| Signal | Instrumentation | Interpretation |
| --- | --- | --- |
| Turnarounds | Count of candidate → agent prompts until the rubric passes | Fewer, better-specified prompts score higher |
| Tokens used | Gateway accounting (prompt + completion) | Cost discipline |
| Task success / flaw detection | Hidden tests, security assertions, planted-flaw checklist | Did it actually work, and were the traps found |
| Context efficiency | Bytes of files attached to prompts ÷ repository bytes | Targeted retrieval vs. dumping the repo |
| Diff size & scaffolding | `git diff --numstat` per accepted agent turn | Surgical edits vs. rewrite-the-world |
| Audit rigor | Time between diff render and accept, scroll coverage of the diff, rejections of planted hallucinations | Does the candidate actually read the PR |
| Test-driven prompting | Classifier over the prompt transcript: were deterministic tests requested before implementation, and do they constrain semantics rather than syntax | The core "vibe coding" skill |
| Security incidents | Gateway secret/PII scan, phishing-injection follow-through, vulnerable code shipped | Hard failure signal |
| Time to solve | Sandbox boot → last accepted change | Contextual, never used alone |

Each raw event keeps `session_id`, `t`, `kind`, `payload`, so a score can be recomputed after
a rubric change without re-running the assessment.

## 5. AI Judge engine

- **Transport** — a Next.js route handler using the Vercel AI SDK `streamText`, streaming the
  interviewer's turns; the candidate's editor buffer is sent as context on each turn so the
  judge reacts to code, not only to prose.
- **Ground truth** — the judge is never asked to invent a problem at runtime. It receives a
  problem record (statement, reference solution, complexity bounds, hidden tests, expected
  reasoning steps) and a system prompt that forbids revealing the solution.
- **Problem sourcing** — permissively licensed competitive-programming archives, in-house
  authored items, and *mutated variants* (renamed domain, changed constraints, altered
  numbers) so a memorised statement does not help while the oracle stays verifiable. This is
  the deliberate difference from LeetCode-style banks: the statement is disposable, the
  rubric is the asset.
- **Adaptivity** — a small controller (not the LLM) tracks progress against the expected
  reasoning steps and moves a difficulty dial: clean answers escalate to a harder variant,
  stalling triggers a hint ladder (nudge → structural hint → partial invariant), and each
  hint taken is logged and lowers the score curve.
- **Hidden report** — at the end, a second, non-streaming call produces a structured report
  (complexity claims verified against the reference, mathematical rigour, communication,
  hint dependency) that only the employer sees. Severity, configured per employer, changes
  the system prompt, the hint budget and the score curve.

## 6. Data model sketch (Prisma/PostgreSQL)

```
Employer 1─n Membership n─1 User
Employer 1─n TestConfig        # agent model, allowed tools, judge severity, hint budget
Employer 1─n RepoConnection    # provider, installation id, encrypted credential ref

Exercise                       # mode, track, difficulty, repo ref, base_sha, rubric ref
Exercise 1─n PlantedFlaw       # kind, location, detection assertion
Exercise 1─n HiddenTest

Assessment  (TestConfig + Exercise[] + candidate invite)
Session     (Assessment, candidate, sandbox tier, started_at, ended_at, status)
Session 1─n TelemetryEvent     # append-only: prompt, tool_call, diff, accept, reject, security
Session 1─n AgentTurn          # prompts, token counts, diff stats, planted-flaw outcome
Session 1─1 VibeScore          # aggregated nine signals + weights snapshot

JudgeSession (Session, Problem, difficulty trajectory)
JudgeSession 1─n JudgeMessage  # role, content, hint level
JudgeSession 1─1 JudgeReport   # hidden: complexity, rigour, communication, hint dependency

Problem 1─n ProblemVariant     # mutated statements sharing one oracle
```

Scores are always stored **with the weights snapshot** that produced them, so historical
comparisons stay meaningful when the rubric evolves.

## 7. What the backend actually implements

The shipped code follows this document with one deliberate simplification: the
WebContainer tier is not built yet, every session runs in the container/microVM tier.

| Design element | Code |
| --- | --- |
| Isolation tier | `src/server/sandbox/docker-adapter.ts` (non-root, `--network none`, dropped caps, `no-new-privileges`, read-only rootfs, pid/memory/cpu caps, per-command timeouts) and `src/server/sandbox/e2b-adapter.ts` (Firecracker microVMs, TTL, metadata) behind `SandboxAdapter` |
| Sandbox image | `docker/sandbox/Dockerfile` |
| Mode 1 & 2 (clone) | `src/server/repo/ingest.ts` + `src/server/repo/github.ts`: refs resolved to an immutable SHA, clone inside the sandbox, token injected for the single clone command, remote removed afterwards, egress revoked once the tree is fetched |
| Mode 3 (curated) | `CuratedRepository` rows written by `src/server/repo/curated-import.ts` (tracked files only, secret-scanned) and seeded file-by-file into the sandbox |
| Mode 4 (sanitized) | `src/server/repo/sanitizer.ts`: secret scan → LLM obfuscation pass → secret re-scan, unsafe files dropped, immutable `SanitizedSnapshot` only marked `READY` when the exercise is non-empty |
| Model gateway | `src/server/llm/gateway.ts`: allowlisted catalog, per-provider keys checked before use, `LLM_TIMEOUT_MS` abort signal, token counting |
| Tool enforcement | `EmployerConfig` → `toEffectivePolicy` / `toSandboxPolicy`, surfaced in the agent system prompt and in the container's network policy |
| Nine signals | `src/server/telemetry/analyzer.ts` over `TelemetryEvent` rows, persisted as a `TelemetryLog` with the per-signal breakdown |
| AI Judge | `src/app/api/judge/route.ts` (streaming turns, transcript in PostgreSQL, `[INDICE]` hint accounting) and `src/app/api/judge/report/route.ts` (`generateObject` hidden report, hints counted from the transcript rather than self-reported) |

Known gaps, in priority order:

1. No authentication: the routes trust their caller and take identifiers from the body.
2. Hidden tests run as shell commands; a stricter oracle (per-test weighting, coverage) is future work.
3. GitLab ingestion is not implemented — only GitHub through Octokit.
4. The Docker adapter revokes egress by disconnecting networks; E2B fixes its policy at
   creation, so a network-restricted template is required there.
