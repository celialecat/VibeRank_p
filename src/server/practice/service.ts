import type { PracticeAttemptStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { serverEnv } from "@/lib/env";
import { AppError, NotFoundError } from "@/server/errors";
import { getSandboxAdapter } from "@/server/sandbox";
import type { SandboxHandle } from "@/server/sandbox/types";
import { hashPassword, verifyPassword } from "@/server/practice/auth";

const PRACTICE_WORKDIR = "/workspace/practice";
const MAX_OUTPUT_CHARS = 8_000;
/** A practice run is a single test command; it must never hold a container for minutes. */
const RUN_TIMEOUT_MS = 60_000;

export async function registerAccount({
  email,
  handle,
  password,
  name,
}: {
  email: string;
  handle: string;
  password: string;
  name?: string;
}) {
  const existing = await prisma.practiceAccount.findFirst({
    where: { OR: [{ handle }, { user: { email } }] },
  });
  if (existing) {
    // One generic message for both cases: enumerating registered emails is a leak.
    throw new AppError("account_exists", "That email or handle is already taken", 409);
  }
  const user = await prisma.user.upsert({
    where: { email },
    create: { email, name, role: "CANDIDATE" },
    update: { name: name ?? undefined },
  });
  return prisma.practiceAccount.create({
    data: { userId: user.id, handle, passwordHash: hashPassword(password) },
  });
}

export async function authenticate({
  email,
  password,
}: {
  email: string;
  password: string;
}) {
  const account = await prisma.practiceAccount.findFirst({
    where: { user: { email } },
    include: { user: true },
  });
  if (!account || !verifyPassword(password, account.passwordHash)) return null;
  return account;
}

export async function accountProfile(accountId: string) {
  const account = await prisma.practiceAccount.findUnique({
    where: { id: accountId },
    include: { user: true },
  });
  if (!account) throw new NotFoundError("PracticeAccount", accountId);
  const attempts = await prisma.practiceAttempt.findMany({
    where: { accountId },
    orderBy: { createdAt: "desc" },
    take: 25,
    include: {
      problem: { select: { slug: true, title: true, difficulty: true, origin: true } },
    },
  });
  const solved = await prisma.practiceAttempt.findMany({
    where: { accountId, status: "PASSED" },
    distinct: ["problemId"],
    select: { problem: { select: { difficulty: true } } },
  });
  const byDifficulty = solved.reduce<Record<string, number>>((counts, row) => {
    counts[row.problem.difficulty] = (counts[row.problem.difficulty] ?? 0) + 1;
    return counts;
  }, {});
  return {
    handle: account.handle,
    email: account.user.email,
    name: account.user.name,
    solved: { total: solved.length, byDifficulty },
    attempts: attempts.map((attempt) => ({
      id: attempt.id,
      status: attempt.status,
      passed: attempt.passed,
      failed: attempt.failed,
      durationMs: attempt.durationMs,
      createdAt: attempt.createdAt,
      problem: attempt.problem,
    })),
  };
}

export type PracticeRunResult = {
  status: PracticeAttemptStatus;
  passed: number;
  failed: number;
  output: string;
  durationMs: number;
};

/**
 * Grades a practice submission by running the problem's tests against the candidate's
 * code **inside an ephemeral sandbox**. As everywhere else on the platform, submitted
 * code is never evaluated in the Node process, and the container is destroyed in a
 * `finally` so a crashed run cannot leak one.
 */
export async function runPracticeAttempt({
  accountId,
  slug,
  code,
}: {
  accountId: string;
  slug: string;
  code: string;
}): Promise<PracticeRunResult & { attemptId: string }> {
  const problem = await prisma.judgeProblem.findUnique({ where: { slug } });
  if (!problem) throw new NotFoundError("JudgeProblem", slug);
  if (!problem.unitTests) {
    throw new AppError(
      "problem_not_runnable",
      `${slug} has no test oracle; it can only be discussed with the AI Judge`,
      409,
    );
  }

  const adapter = getSandboxAdapter();
  const env = serverEnv();
  let handle: SandboxHandle | null = null;
  const startedAt = Date.now();
  try {
    handle = await adapter.create({
      sessionId: `practice-${accountId}-${Date.now()}`,
      workdir: PRACTICE_WORKDIR,
      policy: {
        allowTerminal: false,
        allowBrowser: false,
        allowLinter: false,
        // No egress at all: a practice run has nothing legitimate to fetch.
        allowInternet: false,
        timeLimitMin: 5,
        memoryMb: Math.min(env.SANDBOX_MEMORY_MB, 1024),
        cpus: Math.min(env.SANDBOX_CPUS, 1),
      },
    });
    await adapter.writeFile(handle, `${PRACTICE_WORKDIR}/solution.py`, code);
    await adapter.writeFile(
      handle,
      `${PRACTICE_WORKDIR}/test_solution.py`,
      problem.unitTests,
    );
    const result = await adapter.exec(handle, ["python", "-m", "pytest", "-q"], {
      cwd: PRACTICE_WORKDIR,
      timeoutMs: RUN_TIMEOUT_MS,
    });
    const parsed = parsePytest(`${result.stdout}\n${result.stderr}`);
    // A wrong answer (assertions failed) and a broken submission (import or collection
    // error) are different outcomes: only the first means the candidate had a real go.
    const status: PracticeAttemptStatus =
      result.exitCode === 0
        ? "PASSED"
        : parsed.errors > 0 || parsed.passed + parsed.failed === 0
          ? "ERROR"
          : "FAILED";
    const attempt = await prisma.practiceAttempt.create({
      data: {
        accountId,
        problemId: problem.id,
        code,
        status,
        passed: parsed.passed,
        failed: parsed.failed,
        output: truncate(`${result.stdout}\n${result.stderr}`),
        durationMs: Date.now() - startedAt,
      },
    });
    return {
      attemptId: attempt.id,
      status,
      passed: parsed.passed,
      failed: parsed.failed,
      output: attempt.output,
      durationMs: attempt.durationMs,
    };
  } finally {
    if (handle) await adapter.destroy(handle);
  }
}

/**
 * Reads pytest's summary line (`3 passed, 1 failed, 2 warnings in 0.31s`). Parsing the
 * counters instead of trusting the exit code is what distinguishes a wrong answer
 * (assertions failed) from a broken submission (collection or syntax error).
 */
export function parsePytest(output: string): {
  passed: number;
  failed: number;
  errors: number;
} {
  let tally = { passed: 0, failed: 0, errors: 0 };
  for (const line of output.split("\n")) {
    const summary = /(\d+) (passed|failed|error|errors)\b/g;
    let match: RegExpExecArray | null;
    let sawAny = false;
    const lineTally = { passed: 0, failed: 0, errors: 0 };
    while ((match = summary.exec(line)) !== null) {
      sawAny = true;
      const count = Number(match[1]);
      if (match[2] === "passed") lineTally.passed += count;
      else if (match[2] === "failed") lineTally.failed += count;
      else lineTally.errors += count;
    }
    // Later summary lines win: pytest prints the final tally last.
    if (sawAny) tally = lineTally;
  }
  return tally;
}

function truncate(output: string): string {
  const trimmed = output.trim();
  return trimmed.length > MAX_OUTPUT_CHARS
    ? `${trimmed.slice(0, MAX_OUTPUT_CHARS)}\n… output truncated`
    : trimmed;
}
