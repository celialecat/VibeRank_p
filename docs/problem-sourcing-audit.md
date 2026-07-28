# Problem Sourcing Audit

This file records the branch inspection that turned the dashboard from mock exercise
cards into at least one verifiable end-to-end Vibe Coding mission.

## Branches Inspected

| Branch | What it contains | Production readiness |
| --- | --- | --- |
| `feature/scraper-github-prs` | GitHub PR miner producing before/after JSON pairs from merged bug-fix PRs, with license checks and test-oracle flags. | Realistic, but each repo still needs a sandbox image and install/test command. Not wired yet. |
| `feature/mutation-sabotage` | A Tree-sitter sabotage engine plus a FastAPI CRUD sample, pytest oracle, and calibrated mutation verdicts. | Best first source for Vibe Coding because the project, bug type, and oracle are under our control. Wired in this pass. |
| `feature/open-datasets-hf` | Hugging Face adapters for APPS/GSM-style algorithmic and math rows normalized into executable pytest records. | Useful for AI Judge/practice volume, but high contamination risk. Not a repo-repair mission. |
| `feature/synthetic-evol-instruct` | Evol-Instruct variants over seed problems with inherited oracles and a QA gate. | Good for proprietary variants, but not enough for repo repair until constraints are enforced by new tests. |
| `feature/research-papers-arxiv` | arXiv abstract concept detector that authors accessible algo/math warm-ups with runnable oracles. | Good for fresh reasoning prompts, not a codebase repair task. |
| `poc/problem-engine` | Cross-branch index and audit summary. | Documentation source. |

## Wired Mission

The seeded assessment `seed-ticket-audit-assessment` now comes from
`feature/mutation-sabotage:samples/fastapi_crud`.

- Source project: FastAPI ticket CRUD service.
- Mutation family: `silent_dependency_sabotage`.
- Sabotaged target: `create_ticket@audited`.
- Candidate symptom: CRUD still works, but one mutating endpoint no longer appears in
  the audit trail.
- Visible test: public CRUD smoke test.
- Hidden tests: audit trail invariant, auth/status-transition invariant, ranking latency
  budget.
- Scoring basis: real hidden test results, sandbox diff stats, telemetry, and prompt
  counts.

The dashboard card now labels this as a mutation-sabotage curated problem instead of a
fake Fastify open-source issue. Future cards should only be marked as open-source once
their `RepositoryConfig` points to a pinned public repo commit with a known setup command
and oracle.

## Next Real Problems To Wire

1. Import one `feature/scraper-github-prs` JSON pair whose repository has a simple
   install/test command and permissive license.
2. Add one `feature/open-datasets-hf` algorithmic problem to the AI Judge bank, with its
   executable pytest oracle available through practice mode.
3. Add one `feature/research-papers-arxiv` warm-up to the AI Judge bank, clearly labelled
   as a prerequisite exercise rather than a research-level task.
