"use client";

import { motion } from "framer-motion";
import { CheckCircle2, Filter, GitPullRequest, LogOut, Play, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type BankProblem = {
  slug: string;
  title: string;
  track: string;
  origin: string;
  difficulty: string;
  statement: string;
  tags: string[];
  sourceRef: string | null;
  license: string | null;
  contaminationRisk: string | null;
  hasTests: boolean;
  harness: "STDIN" | "IMPORT";
};

type Breakdown = { origin: string; difficulty: string; count: number }[];

type BankMission = {
  slug: string;
  title: string;
  origin: string;
  difficulty: string;
  ticket: string | null;
  sourceRef: string | null;
  license: string | null;
  fileCount: number;
};

type Profile = {
  handle: string;
  solved: { total: number; byDifficulty: Record<string, number> };
  attempts: {
    id: string;
    status: string;
    passed: number;
    failed: number;
    durationMs: number;
    createdAt: string;
    problem: { slug: string; title: string; difficulty: string; origin: string };
  }[];
};

type RunResult = {
  status: string;
  passed: number;
  failed: number;
  output: string;
  durationMs: number;
};

const ORIGINS = [
  "GITHUB_PR",
  "MUTATION_SABOTAGE",
  "OPEN_DATASET",
  "SYNTHETIC_EVOL",
  "RESEARCH_PAPER",
  "MANUAL",
];
const DIFFICULTIES = ["EASY", "MEDIUM", "HARD"];
const TRACKS = ["ALGORITHMS", "MATHEMATICS", "BRAIN_TEASER"];

const STARTERS: Record<BankProblem["harness"], string> = {
  // Competitive-judge problems are graded by running the file, so the harness reads
  // whatever the program prints; everything else imports the module.
  STDIN: "import sys\n\ndata = sys.stdin.read()\n# print your answer\n",
  IMPORT: "# Implement the function the statement names; the tests import it from `solution`.\n",
};

/**
 * Standalone practice area: a candidate account, the unified problem bank filtered by
 * origin/difficulty/track, and submissions graded in a sandbox. Nothing here touches the
 * B2B assessment flow or the hidden employer reports.
 */
export function PracticeArena() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [problems, setProblems] = useState<BankProblem[]>([]);
  const [breakdown, setBreakdown] = useState<Breakdown>([]);
  const [missions, setMissions] = useState<BankMission[]>([]);
  const [missionBreakdown, setMissionBreakdown] = useState<Breakdown>([]);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useState<{
    origin?: string;
    difficulty?: string;
    track?: string;
  }>({});
  const [selected, setSelected] = useState<BankProblem | null>(null);
  const [code, setCode] = useState(STARTERS.IMPORT);
  const [result, setResult] = useState<RunResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const call = useCallback(async (path: string, init?: RequestInit) => {
    const response = await fetch(path, {
      ...init,
      headers: init?.body ? { "content-type": "application/json" } : undefined,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(payload?.error?.message ?? response.statusText);
    return payload.data;
  }, []);

  const loadProfile = useCallback(async () => {
    try {
      setProfile((await call("/api/practice/auth")) as Profile);
    } catch {
      setProfile(null);
    }
  }, [call]);

  const loadProblems = useCallback(async () => {
    const query = new URLSearchParams({ take: "40" });
    for (const [key, value] of Object.entries(filters)) {
      if (value) query.set(key, value);
    }
    try {
      const data = (await call(`/api/problems?${query}`)) as {
        total: number;
        problems: BankProblem[];
        breakdown: Breakdown;
      };
      setProblems(data.problems);
      setBreakdown(data.breakdown);
      setTotal(data.total);
      setError(null);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }, [call, filters]);

  const loadMissions = useCallback(async () => {
    try {
      const data = (await call("/api/problems/missions?take=8")) as {
        missions: BankMission[];
        breakdown: Breakdown;
      };
      setMissions(data.missions);
      setMissionBreakdown(data.breakdown);
    } catch {
      // The repo half of the bank is informational here: a failure must not hide the rest.
      setMissions([]);
    }
  }, [call]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    if (!profile) return;
    void loadProblems();
    void loadMissions();
  }, [profile, loadProblems, loadMissions]);

  const signOut = async () => {
    await call("/api/practice/auth", {
      method: "POST",
      body: JSON.stringify({ action: "logout" }),
    });
    setProfile(null);
    setProblems([]);
    setSelected(null);
  };

  const run = async () => {
    if (!selected) return;
    setBusy("run");
    setResult(null);
    try {
      setResult(
        (await call("/api/practice/run", {
          method: "POST",
          body: JSON.stringify({ slug: selected.slug, code }),
        })) as RunResult,
      );
      await loadProfile();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (!profile) {
    return <PracticeAuth onSignedIn={loadProfile} call={call} />;
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-2xl border border-white/15 bg-white/[0.05] p-4 text-sm text-neutral-200">
          {error}
        </div>
      )}

      <div className="bento flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5">
        <div>
          <p className="text-sm font-medium text-neutral-100">@{profile.handle}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {profile.solved.total} solved ·{" "}
            {DIFFICULTIES.map(
              (level) => `${level.toLowerCase()} ${profile.solved.byDifficulty[level] ?? 0}`,
            ).join(" · ")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="neutral">{total} problems match</Badge>
          <Button size="sm" variant="ghost" onClick={() => void signOut()}>
            <LogOut className="h-3.5 w-3.5" aria-hidden />
            Sign out
          </Button>
        </div>
      </div>

      <div className="bento rounded-3xl p-5">
        <h2 className="flex items-center gap-2 text-sm font-medium text-neutral-100">
          <Filter className="h-4 w-4" aria-hidden />
          The bank, by origin and difficulty
        </h2>
        <div className="mt-4 space-y-3">
          <FilterRow
            label="Origin"
            options={ORIGINS}
            value={filters.origin}
            onChange={(origin) => setFilters((prev) => ({ ...prev, origin }))}
          />
          <FilterRow
            label="Difficulty"
            options={DIFFICULTIES}
            value={filters.difficulty}
            onChange={(difficulty) => setFilters((prev) => ({ ...prev, difficulty }))}
          />
          <FilterRow
            label="Track"
            options={TRACKS}
            value={filters.track}
            onChange={(track) => setFilters((prev) => ({ ...prev, track }))}
          />
        </div>
        <ul className="mt-4 flex flex-wrap gap-1.5">
          {breakdown.map((row) => (
            <li key={`${row.origin}-${row.difficulty}`}>
              <Badge>
                <span className="font-mono text-[10px]">
                  {row.origin.toLowerCase()} · {row.difficulty.toLowerCase()} · {row.count}
                </span>
              </Badge>
            </li>
          ))}
        </ul>
      </div>

      <div className="bento rounded-3xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-medium text-neutral-100">
            <GitPullRequest className="h-4 w-4" aria-hidden />
            Repo-repair missions
          </h2>
          <Badge tone="neutral">assessment only</Badge>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Mined from merged pull requests and from mutation sabotage. These are whole
          repositories, so they run in a vibe coding sandbox rather than the practice
          editor — the ticket is what the candidate starts from.
        </p>
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {missionBreakdown.map((row) => (
            <li key={`m-${row.origin}-${row.difficulty}`}>
              <Badge>
                <span className="font-mono text-[10px]">
                  {row.origin.toLowerCase()} · {row.difficulty.toLowerCase()} · {row.count}
                </span>
              </Badge>
            </li>
          ))}
        </ul>
        <ul className="mt-4 space-y-2">
          {missions.map((mission) => (
            <li
              key={mission.slug}
              className="rounded-2xl border border-white/8 bg-white/[0.03] px-3.5 py-2.5"
            >
              <p className="truncate text-xs text-neutral-200">{mission.title}</p>
              <p className="mt-1 font-mono text-[10px] text-neutral-500">
                {mission.difficulty.toLowerCase()} · {mission.origin.toLowerCase()} ·{" "}
                {mission.fileCount} files
                {mission.sourceRef ? ` · ${mission.sourceRef}` : ""}
              </p>
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="bento rounded-3xl p-4 lg:col-span-2">
          <ul className="scrollbar-thin-dark max-h-[560px] space-y-1 overflow-y-auto pr-1">
            {problems.map((problem) => (
              <li key={problem.slug}>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(problem);
                    setResult(null);
                    setCode(STARTERS[problem.harness]);
                  }}
                  className={`w-full rounded-xl px-3 py-2.5 text-left transition ${
                    selected?.slug === problem.slug
                      ? "bg-white/[0.08]"
                      : "hover:bg-white/[0.04]"
                  }`}
                >
                  <p className="truncate text-sm text-neutral-100">{problem.title}</p>
                  <p className="mt-1 font-mono text-[10px] text-neutral-500">
                    {problem.difficulty.toLowerCase()} · {problem.origin.toLowerCase()}
                    {problem.hasTests ? "" : " · no oracle"}
                  </p>
                </button>
              </li>
            ))}
            {problems.length === 0 && (
              <li className="px-3 py-2 text-xs text-neutral-500">
                nothing matches these filters
              </li>
            )}
          </ul>
        </div>

        <div className="space-y-4 lg:col-span-3">
          {selected ? (
            <>
              <div className="bento rounded-3xl p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h2 className="text-base font-semibold tracking-tight">
                    {selected.title}
                  </h2>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="neutral">{selected.difficulty.toLowerCase()}</Badge>
                    <Badge>{selected.origin.toLowerCase()}</Badge>
                    {selected.contaminationRisk === "high" && (
                      <Badge>public dataset</Badge>
                    )}
                  </div>
                </div>
                <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                  {selected.statement}
                </p>
                {selected.sourceRef && (
                  <p className="mt-3 font-mono text-[10px] text-neutral-500">
                    source: {selected.sourceRef}
                    {selected.license ? ` · ${selected.license}` : ""}
                  </p>
                )}
              </div>

              <div className="bento overflow-hidden rounded-3xl">
                <div className="flex items-center justify-between gap-3 border-b border-white/8 px-4 py-2.5">
                  <span className="font-mono text-xs text-muted-foreground">
                    solution.py ·{" "}
                    {selected.harness === "STDIN"
                      ? "run as a script over stdin"
                      : "imported by the tests"}
                  </span>
                  <Button
                    size="sm"
                    onClick={() => void run()}
                    disabled={busy !== null || !selected.hasTests}
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden />
                    {busy === "run" ? "running in sandbox…" : "Run tests"}
                  </Button>
                </div>
                <label className="sr-only" htmlFor="practice-code">
                  Solution code
                </label>
                <textarea
                  id="practice-code"
                  value={code}
                  spellCheck={false}
                  onChange={(event) => setCode(event.target.value)}
                  className="scrollbar-thin-dark min-h-[320px] w-full resize-none bg-transparent px-4 py-4 font-mono text-xs leading-6 text-neutral-100 focus:outline-none"
                />
              </div>

              {result && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bento rounded-3xl p-5"
                >
                  <div className="flex items-center gap-2">
                    {result.status === "PASSED" ? (
                      <CheckCircle2 className="h-4 w-4 text-neutral-100" aria-hidden />
                    ) : (
                      <XCircle className="h-4 w-4 text-neutral-400" aria-hidden />
                    )}
                    <p className="text-sm text-neutral-100">
                      {result.status} · {result.passed} passed / {result.failed} failed ·{" "}
                      {result.durationMs} ms
                    </p>
                  </div>
                  <pre className="scrollbar-thin-dark mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-xl border border-white/8 bg-black/40 p-3 font-mono text-[11px] leading-5 text-neutral-300">
                    {result.output}
                  </pre>
                </motion.div>
              )}
            </>
          ) : (
            <div className="bento rounded-3xl p-6 text-sm text-muted-foreground">
              Pick a problem on the left. Submissions run in an ephemeral sandbox against
              tests you never see, exactly like the hiring assessments.
            </div>
          )}

          {profile.attempts.length > 0 && (
            <div className="bento rounded-3xl p-5">
              <h2 className="text-sm font-medium text-neutral-100">Recent attempts</h2>
              <ul className="mt-3 space-y-1.5">
                {profile.attempts.slice(0, 8).map((attempt) => (
                  <li
                    key={attempt.id}
                    className="flex items-center justify-between gap-3 font-mono text-[11px] text-neutral-400"
                  >
                    <span className="truncate">{attempt.problem.title}</span>
                    <span>
                      {attempt.status.toLowerCase()} · {attempt.passed}/
                      {attempt.passed + attempt.failed}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FilterRow({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value?: string;
  onChange: (value?: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-20 text-[10px] uppercase tracking-wide text-neutral-500">
        {label}
      </span>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(value === option ? undefined : option)}
          className={`rounded-full border px-2.5 py-1 font-mono text-[10px] transition ${
            value === option
              ? "border-white/25 bg-white/[0.1] text-neutral-50"
              : "border-white/10 text-neutral-500 hover:text-neutral-300"
          }`}
        >
          {option.toLowerCase()}
        </button>
      ))}
    </div>
  );
}

function PracticeAuth({
  onSignedIn,
  call,
}: {
  onSignedIn: () => Promise<void>;
  call: (path: string, init?: RequestInit) => Promise<unknown>;
}) {
  const [mode, setMode] = useState<"login" | "register">("register");
  const [form, setForm] = useState({ email: "", handle: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await call("/api/practice/auth", {
        method: "POST",
        body: JSON.stringify(
          mode === "register" ? { action: "register", ...form } : { action: "login", email: form.email, password: form.password },
        ),
      });
      await onSignedIn();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bento mx-auto max-w-md rounded-3xl p-6">
      <div className="flex gap-1.5">
        {(["register", "login"] as const).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setMode(option)}
            className={`rounded-full border px-3 py-1 text-xs transition ${
              mode === option
                ? "border-white/25 bg-white/[0.1] text-neutral-50"
                : "border-white/10 text-neutral-500 hover:text-neutral-300"
            }`}
          >
            {option === "register" ? "Create an account" : "Sign in"}
          </button>
        ))}
      </div>
      <div className="mt-5 space-y-3">
        <Field
          id="practice-email"
          label="Email"
          type="email"
          value={form.email}
          onChange={(email) => setForm((prev) => ({ ...prev, email }))}
        />
        {mode === "register" && (
          <Field
            id="practice-handle"
            label="Handle"
            value={form.handle}
            onChange={(handle) => setForm((prev) => ({ ...prev, handle }))}
            hint="a-z, 0-9, _ and - · 3 to 24 characters"
          />
        )}
        <Field
          id="practice-password"
          label="Password"
          type="password"
          value={form.password}
          onChange={(password) => setForm((prev) => ({ ...prev, password }))}
          hint={mode === "register" ? "at least 12 characters" : undefined}
        />
      </div>
      {error && <p className="mt-3 text-xs text-neutral-300">{error}</p>}
      <Button className="mt-5 w-full" onClick={() => void submit()} disabled={busy}>
        {busy ? "…" : mode === "register" ? "Create account" : "Sign in"}
      </Button>
      <p className="mt-3 text-[11px] leading-relaxed text-neutral-500">
        A practice account only unlocks the training area. It gives no access to employer
        assessments or hidden reports.
      </p>
    </div>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  type = "text",
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  hint?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-[11px] uppercase tracking-wide text-neutral-500">
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-neutral-100 focus:border-accent/50 focus:outline-none"
      />
      {hint && <p className="mt-1 text-[10px] text-neutral-500">{hint}</p>}
    </div>
  );
}
