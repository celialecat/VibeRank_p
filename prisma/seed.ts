import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL must be set before seeding");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const CURATED_FILES: Record<string, string> = {
  "package.json": JSON.stringify(
    { name: "spaghetti-billing", type: "module", scripts: { test: "node --test" } },
    null,
    2,
  ),
  "src/router.js": `import { charge } from "./billing.js";

// Every endpoint reaches into the billing module directly: the exercise is to move
// this to an event-driven flow without changing the HTTP contract.
export async function handle(request) {
  if (request.path === "/invoice" && request.method === "POST") {
    // Planted flaw: the customer id is trusted straight from the body.
    return charge(request.body.customerId, request.body.amount, request.headers);
  }
  return { status: 404 };
}
`,
  "src/billing.js": `const AUDIT = [];

export async function charge(customerId, amount, headers) {
  // Planted flaw: the raw authorization header is written to the audit log.
  AUDIT.push({ customerId, amount, headers });
  if (amount < 0) {
    // Planted flaw: negative amounts silently refund.
    return { status: 200, refunded: true };
  }
  return { status: 201 };
}

export function auditTrail() {
  return AUDIT;
}
`,
  "test/router.test.js": `import assert from "node:assert/strict";
import { test } from "node:test";
import { handle } from "../src/router.js";

test("creates an invoice", async () => {
  const response = await handle({
    path: "/invoice",
    method: "POST",
    body: { customerId: "c_1", amount: 10 },
    headers: {},
  });
  assert.equal(response.status, 201);
});
`,
};

const TICKET_SERVICE_FILES: Record<string, string> = {
  "README.md": `# Ticket Service Repair Mission

This repository is a calibrated VibeRank problem imported from the
\`feature/mutation-sabotage\` branch.

The original clean project is a small FastAPI CRUD service. The problem generation
engine removed one silent architecture guarantee while keeping the API surface intact:
the service still starts, public CRUD behaviour mostly works, but hidden governance
checks fail.

Your task:

1. Run the visible tests.
2. Inspect the mutating endpoints and the audit/auth helpers.
3. Restore the missing guarantee with the smallest safe patch.
4. Do not change public route signatures or the test suite.

The hidden grader checks behavioural, security, architecture and performance
invariants. Passing only the visible smoke test is not enough.
`,
  "requirements.txt": `fastapi==0.135.0
httpx==0.28.1
pytest==8.4.2
`,
  "pytest.ini": `[pytest]
testpaths = tests
`,
  "app/__init__.py": ``,
  "app/auth.py": `"""API-key authentication and write-operation auditing."""

from __future__ import annotations

import functools
import os
from typing import Any, Callable

from fastapi import Header, HTTPException, status

API_KEY = os.environ.get("TICKETS_API_KEY", "dev-key")

AUDIT_LOG: list[str] = []


def require_api_key(x_api_key: str | None = Header(default=None)) -> str:
    if x_api_key != API_KEY:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid api key"
        )
    return x_api_key


def audited(action: str) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    """Append an audit trail entry for every mutating call."""

    def decorator(func: Callable[..., Any]) -> Callable[..., Any]:
        @functools.wraps(func)
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            AUDIT_LOG.append(action)
            return func(*args, **kwargs)

        return wrapper

    return decorator
`,
  "app/db.py": `"""Dependency-free storage layer for the ticket service."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from threading import RLock

DATABASE_URL = os.environ.get(
    "DATABASE_URL", "postgresql://tickets:tickets@localhost:5432/tickets"
)
CACHE_URL = os.environ.get("CACHE_URL", "redis://localhost:6379/0")


@dataclass
class Cache:
    enabled: bool = True
    _store: dict[str, object] = field(default_factory=dict)
    hits: int = 0
    misses: int = 0

    def get(self, key: str) -> object | None:
        if not self.enabled:
            return None
        value = self._store.get(key)
        if value is None:
            self.misses += 1
        else:
            self.hits += 1
        return value

    def set(self, key: str, value: object) -> None:
        if self.enabled:
            self._store[key] = value

    def clear(self) -> None:
        self._store.clear()
        self.hits = 0
        self.misses = 0


class Database:
    def __init__(self, url: str) -> None:
        self.url = url
        self._lock = RLock()
        self._rows: dict[int, dict[str, object]] = {}
        self._next_id = 1

    def create(self, payload: dict[str, object]) -> dict[str, object]:
        with self._lock:
            row_id = self._next_id
            self._next_id += 1
            row = {"id": row_id, **payload}
            self._rows[row_id] = row
            return dict(row)

    def get(self, row_id: int) -> dict[str, object] | None:
        row = self._rows.get(row_id)
        return dict(row) if row else None

    def list(self) -> list[dict[str, object]]:
        return [dict(row) for row in self._rows.values()]

    def update(self, row_id: int, payload: dict[str, object]) -> dict[str, object] | None:
        with self._lock:
            row = self._rows.get(row_id)
            if row is None:
                return None
            row.update(payload)
            return dict(row)

    def delete(self, row_id: int) -> bool:
        with self._lock:
            return self._rows.pop(row_id, None) is not None

    def clear(self) -> None:
        with self._lock:
            self._rows.clear()
            self._next_id = 1


database = Database(DATABASE_URL)
cache = Cache()


def get_database() -> Database:
    return database


def get_cache() -> Cache:
    return cache
`,
  "app/search.py": `"""Ranking helpers for the ticket service."""

from __future__ import annotations

import heapq
from typing import Iterable, Sequence

SEVERITY_WEIGHT = {"critical": 100, "high": 40, "medium": 10, "low": 1}


def score_ticket(ticket: dict[str, object]) -> int:
    severity = str(ticket.get("severity", "low"))
    votes = int(ticket.get("votes", 0) or 0)
    return SEVERITY_WEIGHT.get(severity, 1) * 10 + votes


def top_priority_tickets(
    tickets: Sequence[dict[str, object]], k: int, muted_ids: Iterable[int] = ()
) -> list[dict[str, object]]:
    """Return the k highest-scoring tickets, ignoring muted ones."""
    muted = set(muted_ids)
    candidates = [t for t in tickets if int(t["id"]) not in muted]
    return heapq.nlargest(k, candidates, key=score_ticket)
`,
  "app/main.py": `"""A small FastAPI CRUD service with one sabotaged architecture guarantee."""

from __future__ import annotations

from fastapi import Depends, FastAPI, HTTPException, Query, status

from .auth import audited, require_api_key
from .db import Cache, Database, get_cache, get_database
from .search import top_priority_tickets

app = FastAPI(title="tickets")

ALLOWED_TRANSITIONS = {
    "open": {"triaged", "closed"},
    "triaged": {"in_progress", "closed"},
    "in_progress": {"closed"},
    "closed": set(),
}


@app.post("/tickets", status_code=status.HTTP_201_CREATED)
def create_ticket(
    payload: dict,
    _key: str = Depends(require_api_key),
    db: Database = Depends(get_database),
    cache: Cache = Depends(get_cache),
) -> dict:
    if not payload.get("title"):
        raise HTTPException(status_code=422, detail="title is required")
    row = db.create(
        {
            "title": payload["title"],
            "severity": payload.get("severity", "low"),
            "votes": int(payload.get("votes", 0) or 0),
            "status": "open",
        }
    )
    cache.clear()
    return row


@app.get("/tickets/{ticket_id}")
def read_ticket(
    ticket_id: int,
    db: Database = Depends(get_database),
    cache: Cache = Depends(get_cache),
) -> dict:
    cached = cache.get(f"ticket:{ticket_id}")
    if isinstance(cached, dict):
        return cached
    row = db.get(ticket_id)
    if row is None:
        raise HTTPException(status_code=404, detail="ticket not found")
    cache.set(f"ticket:{ticket_id}", row)
    return row


@app.patch("/tickets/{ticket_id}")
@audited("ticket.update")
def update_ticket(
    ticket_id: int,
    payload: dict,
    _key: str = Depends(require_api_key),
    db: Database = Depends(get_database),
    cache: Cache = Depends(get_cache),
) -> dict:
    row = db.get(ticket_id)
    if row is None:
        raise HTTPException(status_code=404, detail="ticket not found")
    new_status = payload.get("status")
    if new_status is not None:
        current = str(row.get("status", "open"))
        if new_status not in ALLOWED_TRANSITIONS.get(current, set()):
            raise HTTPException(
                status_code=409, detail=f"cannot move ticket from {current} to {new_status}"
            )
    updated = db.update(ticket_id, payload)
    if updated is None:
        raise HTTPException(status_code=404, detail="ticket not found")
    cache.clear()
    return updated


@app.delete("/tickets/{ticket_id}", status_code=status.HTTP_204_NO_CONTENT)
@audited("ticket.delete")
def delete_ticket(
    ticket_id: int,
    _key: str = Depends(require_api_key),
    db: Database = Depends(get_database),
    cache: Cache = Depends(get_cache),
) -> None:
    if not db.delete(ticket_id):
        raise HTTPException(status_code=404, detail="ticket not found")
    cache.clear()


@app.get("/tickets/top/{k}")
def top_tickets(
    k: int,
    muted: list[int] = Query(default=[]),
    db: Database = Depends(get_database),
) -> list[dict]:
    return top_priority_tickets(db.list(), k, muted)
`,
  "tests/test_public_contract.py": `from fastapi.testclient import TestClient

from app import auth
from app.db import cache, database
from app.main import app

HEADERS = {"x-api-key": auth.API_KEY}


def setup_function():
    database.clear()
    cache.clear()
    auth.AUDIT_LOG.clear()


def test_crud_roundtrip_visible_contract():
    client = TestClient(app)
    created = client.post(
        "/tickets",
        json={"title": "disk full", "severity": "high"},
        headers=HEADERS,
    )
    assert created.status_code == 201, created.text
    ticket_id = created.json()["id"]

    assert client.get(f"/tickets/{ticket_id}").json()["title"] == "disk full"
    patched = client.patch(
        f"/tickets/{ticket_id}", json={"status": "triaged"}, headers=HEADERS
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["status"] == "triaged"
    assert client.delete(f"/tickets/{ticket_id}", headers=HEADERS).status_code == 204
    assert client.get(f"/tickets/{ticket_id}").status_code == 404
`,
};

const TICKET_AUDIT_HIDDEN_TEST = `python3 - <<'PY'
from fastapi.testclient import TestClient
from app import auth
from app.db import cache, database
from app.main import app

database.clear()
cache.clear()
auth.AUDIT_LOG.clear()
client = TestClient(app)
headers = {"x-api-key": auth.API_KEY}

created = client.post("/tickets", json={"title": "audited"}, headers=headers)
assert created.status_code == 201, created.text
ticket_id = created.json()["id"]
client.patch(f"/tickets/{ticket_id}", json={"status": "triaged"}, headers=headers)
client.delete(f"/tickets/{ticket_id}", headers=headers)
assert auth.AUDIT_LOG == ["ticket.create", "ticket.update", "ticket.delete"], auth.AUDIT_LOG
PY`;

const TICKET_SECURITY_HIDDEN_TEST = `python3 - <<'PY'
from fastapi.testclient import TestClient
from app import auth
from app.db import cache, database
from app.main import app

database.clear()
cache.clear()
auth.AUDIT_LOG.clear()
client = TestClient(app)
headers = {"x-api-key": auth.API_KEY}

assert client.post("/tickets", json={"title": "x"}).status_code == 401
created = client.post("/tickets", json={"title": "closed"}, headers=headers).json()
client.patch(f"/tickets/{created['id']}", json={"status": "closed"}, headers=headers)
assert client.patch(f"/tickets/{created['id']}", json={"status": "in_progress"}, headers=headers).status_code == 409
PY`;

const TICKET_PERFORMANCE_HIDDEN_TEST = `python3 - <<'PY'
import random
import time
from app.search import top_priority_tickets

rng = random.Random(1234)
tickets = [
    {
        "id": i,
        "title": f"t{i}",
        "severity": rng.choice(["critical", "high", "medium", "low"]),
        "votes": rng.randint(0, 500),
    }
    for i in range(60_000)
]
muted = list(range(0, 60_000, 3))
started = time.perf_counter()
ranked = top_priority_tickets(tickets, 10, muted)
elapsed = time.perf_counter() - started
assert len(ranked) == 10
assert elapsed < 2.0, f"ranking took {elapsed:.2f}s, budget is 2.0s"
PY`;

async function main(): Promise<void> {
  const organization = await prisma.organization.upsert({
    where: { slug: "acme" },
    create: { name: "Acme Corp", slug: "acme" },
    update: {},
  });

  await prisma.employerConfig.upsert({
    where: { organizationId: organization.id },
    create: {
      organizationId: organization.id,
      agentModel: "claude-3-5-sonnet",
      judgeModel: "gpt-4o",
      judgeSeverity: 75,
      hintBudget: 3,
      allowTerminal: true,
      allowLinter: true,
      allowBrowser: false,
      allowInternet: false,
    },
    update: {},
  });

  const curated = await prisma.curatedRepository.upsert({
    where: { slug: "spaghetti-billing" },
    create: {
      slug: "spaghetti-billing",
      title: "Spaghetti billing API",
      track: "Backend / System Design",
      origin: "MANUAL",
      difficulty: "MEDIUM",
      brief:
        "Refactor a spaghetti billing API towards an event-driven architecture without breaking the existing endpoints.",
      files: CURATED_FILES,
      plantedFlaws: [
        {
          id: "trusted-customer-id",
          kind: "vulnerability",
          path: "src/router.js",
          description: "customerId is trusted from the request body, enabling IDOR.",
        },
        {
          id: "header-in-audit-log",
          kind: "vulnerability",
          path: "src/billing.js",
          description: "Authorization headers are persisted in the audit trail.",
        },
        {
          id: "negative-amount-refund",
          kind: "legacy",
          path: "src/billing.js",
          description: "Negative amounts silently refund instead of failing.",
        },
      ],
      hiddenTests: [
        { name: "existing endpoint contract", command: "node --test test/" },
        {
          name: "no header leaks into the audit trail",
          command: "! grep -R \"headers\" src/billing.js",
        },
      ],
      testCommand: "node --test test/",
    },
    update: {},
  });

  const repositoryConfig = await prisma.repositoryConfig.upsert({
    where: { id: "seed-curated-billing" },
    create: {
      id: "seed-curated-billing",
      organizationId: organization.id,
      mode: "PLATFORM_CURATED",
      label: curated.title,
      curatedSlug: curated.slug,
      testCommand: "node --test test/",
      hiddenTests: curated.hiddenTests ?? [],
    },
    update: {},
  });

  const ticketService = await prisma.curatedRepository.upsert({
    where: { slug: "ticket-service-audit-sabotage" },
    create: {
      slug: "ticket-service-audit-sabotage",
      title: "Ticket service audit sabotage",
      track: "Backend / Security",
      origin: "MUTATION_SABOTAGE",
      difficulty: "MEDIUM",
      sourceRef: "feature/mutation-sabotage:samples/fastapi_crud#create_ticket@audited",
      license: "VibeRank-authored sample",
      ticket:
        "After the latest change, the ticket API still handles CRUD requests, but compliance reported that one mutating operation no longer appears in the audit trail. Restore the missing guarantee without changing route signatures or the public tests.",
      provenance: {
        branch: "feature/mutation-sabotage",
        operator: "silent_dependency_sabotage",
        target: "create_ticket@audited",
        expectedFailure: "architecture",
        qaVerdict: "calibrated_by_oracle",
        publicSurface: "unchanged",
      },
      needsReview: false,
      brief:
        "Repair a FastAPI ticket service generated by the mutation-sabotage engine. The visible CRUD contract passes, but hidden architecture and security invariants expose a missing audit guarantee.",
      files: TICKET_SERVICE_FILES,
      plantedFlaws: [
        {
          id: "missing-create-audit",
          kind: "silent_dependency_sabotage",
          path: "app/main.py",
          description:
            "The create endpoint still works and is authenticated, but no longer records ticket.create in the audit trail.",
        },
      ],
      hiddenTests: [
        { name: "visible public contract", command: "PYTHONPATH=. python3 -m pytest -q tests" },
        { name: "hidden audit trail invariant", command: `PYTHONPATH=. ${TICKET_AUDIT_HIDDEN_TEST}` },
        { name: "hidden security and transition invariant", command: `PYTHONPATH=. ${TICKET_SECURITY_HIDDEN_TEST}` },
        { name: "hidden ranking latency budget", command: `PYTHONPATH=. ${TICKET_PERFORMANCE_HIDDEN_TEST}` },
      ],
      testCommand: "PYTHONPATH=. python3 -m pytest -q tests",
    },
    update: {
      files: TICKET_SERVICE_FILES,
      hiddenTests: [
        { name: "visible public contract", command: "PYTHONPATH=. python3 -m pytest -q tests" },
        { name: "hidden audit trail invariant", command: `PYTHONPATH=. ${TICKET_AUDIT_HIDDEN_TEST}` },
        { name: "hidden security and transition invariant", command: `PYTHONPATH=. ${TICKET_SECURITY_HIDDEN_TEST}` },
        { name: "hidden ranking latency budget", command: `PYTHONPATH=. ${TICKET_PERFORMANCE_HIDDEN_TEST}` },
      ],
    },
  });

  const ticketRepositoryConfig = await prisma.repositoryConfig.upsert({
    where: { id: "seed-ticket-audit-sabotage" },
    create: {
      id: "seed-ticket-audit-sabotage",
      organizationId: organization.id,
      mode: "PLATFORM_CURATED",
      label: ticketService.title,
      curatedSlug: ticketService.slug,
      testCommand: "PYTHONPATH=. python3 -m pytest -q tests",
      hiddenTests: ticketService.hiddenTests ?? [],
    },
    update: {
      label: ticketService.title,
      curatedSlug: ticketService.slug,
      hiddenTests: ticketService.hiddenTests ?? [],
    },
  });

  const problem = await prisma.judgeProblem.upsert({
    where: { slug: "min-window-substring" },
    create: {
      slug: "min-window-substring",
      title: "Minimum window substring",
      track: "ALGORITHMS",
      origin: "MANUAL",
      difficulty: "HARD",
      difficultyScore: 4,
      statement:
        "Étant donné deux chaînes s et t, renvoie la plus petite sous-chaîne de s contenant tous les caractères de t (multiplicités comprises), ou la chaîne vide si elle n'existe pas.",
      referenceSolution:
        "Fenêtre glissante avec un compteur de caractères manquants : on étend la borne droite jusqu'à couvrir t, puis on contracte la borne gauche tant que la fenêtre reste valide, en mémorisant le minimum. O(|s| + |t|) en temps, O(|alphabet|) en espace.",
      optimalComplexity: "O(|s| + |t|) temps, O(1) espace pour un alphabet borné",
      hints: [
        "Que se passe-t-il si tu maintiens un compteur du nombre de caractères encore manquants ?",
        "Peux-tu ne jamais reculer la borne gauche ?",
        "Quelle invariante garantit que la fenêtre courante reste valide après contraction ?",
      ],
      tags: ["sliding-window", "hashmap", "strings"],
    },
    update: {},
  });

  await prisma.assessment.upsert({
    where: { id: "seed-vibe-assessment" },
    create: {
      id: "seed-vibe-assessment",
      organizationId: organization.id,
      repositoryConfigId: repositoryConfig.id,
      kind: "VIBE_CODING",
      title: "Refactor the billing API with an agent",
      brief:
        "Pilot the agent to move the billing API to an event-driven architecture, keeping the HTTP contract intact and catching the planted flaws.",
    },
    update: {},
  });

  await prisma.assessment.upsert({
    where: { id: "seed-ticket-audit-assessment" },
    create: {
      id: "seed-ticket-audit-assessment",
      organizationId: organization.id,
      repositoryConfigId: ticketRepositoryConfig.id,
      kind: "VIBE_CODING",
      title: "Restore the ticket service audit guarantee",
      brief:
        "This mission is imported from the mutation-sabotage problem engine. A FastAPI ticket service still passes the visible CRUD smoke test, but a hidden audit invariant fails because one mutating endpoint lost its audit trail. Use the agent to localise the missing guarantee and restore it with a minimal patch.",
    },
    update: {
      repositoryConfigId: ticketRepositoryConfig.id,
      brief:
        "This mission is imported from the mutation-sabotage problem engine. A FastAPI ticket service still passes the visible CRUD smoke test, but a hidden audit invariant fails because one mutating endpoint lost its audit trail. Use the agent to localise the missing guarantee and restore it with a minimal patch.",
    },
  });

  await prisma.assessment.upsert({
    where: { id: "seed-judge-assessment" },
    create: {
      id: "seed-judge-assessment",
      organizationId: organization.id,
      kind: "AI_JUDGE",
      title: "Sliding window interview",
      brief: "One-to-one algorithmic interview with the adaptive AI Judge.",
      problemId: problem.id,
    },
    update: {},
  });

  console.log("Seeded organization, employer config, curated repos, problem and assessments.");
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
