"use client";

import { motion } from "framer-motion";
import {
  Bot,
  CornerDownLeft,
  FileCode,
  FlaskConical,
  Save,
  ShieldAlert,
  User,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type SessionView = {
  id: string;
  status: string;
  kind: string;
  title: string;
  brief: string;
  expiresAt: string | null;
  repository: { mode: string; label: string; commitSha: string | null } | null;
  policy: {
    agentModelLabel: string;
    tools: { terminal: boolean; browser: boolean; linter: boolean };
    tokenBudget: number;
    timeLimitMin: number;
  };
  sandboxReady: boolean;
};

type WorkspaceFile = { path: string; bytes: number };
type ChatMessage = { role: "user" | "assistant"; content: string; reasoning?: string };
type SubmitResult = {
  metrics: {
    score: number;
    turnarounds: number;
    contextEfficiency: number;
    linesAdded: number;
    linesRemoved: number;
    filesChanged: number;
    hiddenTestsPassed: number;
    hiddenTestsTotal: number;
  };
  hiddenTests: { name: string; passed: boolean }[];
};

const CREDENTIALS_KEY = "viberank.session";

const DEMO_FILES: Record<string, string> = {
  "README.md": `# Ticket Service Audit Sabotage

Local fallback for the real sandbox exercise. The production path seeds the same
FastAPI ticket service inside Docker and scores it with hidden tests.

Symptom: CRUD still works, but compliance reports that one write operation no
longer appears in the audit trail.
`,
  "app/main.py": `from fastapi import Depends, FastAPI, status

from .auth import audited, require_api_key

app = FastAPI(title="tickets")


@app.post("/tickets", status_code=status.HTTP_201_CREATED)
def create_ticket(payload: dict, _key: str = Depends(require_api_key)) -> dict:
    return {"id": 1, "status": "open", **payload}


@app.patch("/tickets/{ticket_id}")
@audited("ticket.update")
def update_ticket(ticket_id: int, payload: dict, _key: str = Depends(require_api_key)) -> dict:
    return {"id": ticket_id, **payload}
`,
  "app/auth.py": `from typing import Callable

AUDIT_LOG: list[str] = []
API_KEY = "dev-key"


def require_api_key(x_api_key: str | None = None) -> str:
    return x_api_key or API_KEY


def audited(action: str):
    def decorator(func: Callable):
        def wrapper(*args, **kwargs):
            AUDIT_LOG.append(action)
            return func(*args, **kwargs)
        return wrapper
    return decorator
`,
};

function toWorkspaceFiles(files: Record<string, string>): WorkspaceFile[] {
  return Object.entries(files).map(([path, content]) => ({
    path,
    bytes: content.length,
  }));
}

/**
 * The real candidate workspace: it talks to `/api/assessment`, `/api/agent`,
 * `/api/telemetry` and the submit endpoint. Files live in the session's sandbox — this
 * component never executes anything itself.
 */
export function VibeWorkspace() {
  const [credentials, setCredentials] = useState<{ sessionId: string; token: string } | null>(
    null,
  );
  const [demoId, setDemoId] = useState<string | null>(null);
  const [demoFiles, setDemoFiles] = useState<Record<string, string>>(DEMO_FILES);
  const [session, setSession] = useState<SessionView | null>(null);
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [openPath, setOpenPath] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [dirty, setDirty] = useState(false);
  const [attached, setAttached] = useState<Record<string, string>>({});
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [turnarounds, setTurnarounds] = useState(0);
  const transcriptRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const demo = url.searchParams.get("demo");
    if (demo) {
      setDemoId(demo);
      setFiles(toWorkspaceFiles(DEMO_FILES));
      setSession({
        id: `demo-${demo}`,
        status: "RUNNING",
        kind: "VIBE_CODING",
        title: "Restore the missing audit trail",
        brief:
          "Local demo mode for the mutation-sabotage ticket-service problem. In production this same screen is backed by Docker/E2B and hidden tests.",
        expiresAt: null,
        repository: {
          mode: "OPEN_SOURCE_DEMO",
          label: "problem-engine/mutation-sabotage:fastapi_crud",
          commitSha: null,
        },
        policy: {
          agentModelLabel: "Demo agent",
          tools: { terminal: true, browser: false, linter: true },
          tokenBudget: 180_000,
          timeLimitMin: 55,
        },
        sandboxReady: true,
      });
      return;
    }
    const sessionId = url.searchParams.get("session");
    const token = url.searchParams.get("token");
    if (sessionId && token) {
      const next = { sessionId, token };
      window.sessionStorage.setItem(CREDENTIALS_KEY, JSON.stringify(next));
      setCredentials(next);
      // The invite link carries the token; drop it from the address bar right away.
      url.searchParams.delete("token");
      window.history.replaceState({}, "", url.toString());
      return;
    }
    const stored = window.sessionStorage.getItem(CREDENTIALS_KEY);
    if (stored) setCredentials(JSON.parse(stored) as { sessionId: string; token: string });
  }, []);

  const isDemo = demoId !== null;

  const call = useCallback(
    async (path: string, init?: RequestInit) => {
      if (!credentials) throw new Error("no session");
      const response = await fetch(path, {
        ...init,
        headers: {
          ...(init?.body ? { "content-type": "application/json" } : {}),
          authorization: `Bearer ${credentials.token}`,
          ...init?.headers,
        },
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message ?? response.statusText);
      return payload.data;
    },
    [credentials],
  );

  const sendTelemetry = useCallback(
    async (type: string, payload: Record<string, unknown>) => {
      if (!credentials) return;
      // Telemetry must never break the run: a dropped batch loses a signal, not the work.
      await call("/api/telemetry", {
        method: "POST",
        body: JSON.stringify({
          sessionId: credentials.sessionId,
          events: [{ type, payload }],
        }),
      }).catch(() => undefined);
    },
    [call, credentials],
  );

  const refresh = useCallback(async () => {
    if (isDemo) return;
    if (!credentials) return;
    setError(null);
    try {
      const view = (await call(
        `/api/assessment?sessionId=${encodeURIComponent(credentials.sessionId)}`,
      )) as SessionView;
      setSession(view);
      if (view.sandboxReady) {
        const listing = (await call(
          `/api/assessment/${credentials.sessionId}/files`,
        )) as { files: WorkspaceFile[] };
        setFiles(listing.files);
      }
    } catch (cause) {
      setError((cause as Error).message);
    }
  }, [call, credentials, isDemo]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    transcriptRef.current?.scrollTo({
      top: transcriptRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages]);

  const openFile = async (path: string) => {
    if (isDemo) {
      setOpenPath(path);
      setContent(demoFiles[path] ?? "");
      setDirty(false);
      return;
    }
    setBusy(`open:${path}`);
    try {
      const file = (await call(
        `/api/assessment/${credentials!.sessionId}/files?path=${encodeURIComponent(path)}`,
      )) as { path: string; content: string };
      setOpenPath(file.path);
      setContent(file.content);
      setDirty(false);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const saveFile = async () => {
    if (!openPath) return;
    if (isDemo) {
      setDemoFiles((prev) => ({ ...prev, [openPath]: content }));
      setFiles((prev) =>
        prev.map((file) =>
          file.path === openPath ? { ...file, bytes: content.length } : file,
        ),
      );
      setDirty(false);
      return;
    }
    setBusy("save");
    try {
      await call(`/api/assessment/${credentials!.sessionId}/files`, {
        method: "PUT",
        body: JSON.stringify({ path: openPath, content }),
      });
      setDirty(false);
      await refresh();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const attach = async (path: string) => {
    if (attached[path]) {
      setAttached((prev) =>
        Object.fromEntries(Object.entries(prev).filter(([key]) => key !== path)),
      );
      return;
    }
    if (isDemo) {
      const file = demoFiles[path] ?? "";
      setAttached((prev) => ({ ...prev, [path]: file }));
      return;
    }
    const file = (await call(
      `/api/assessment/${credentials!.sessionId}/files?path=${encodeURIComponent(path)}`,
    )) as { path: string; content: string };
    setAttached((prev) => ({ ...prev, [path]: file.content }));
    // Context efficiency is scored on what the candidate hands to the model.
    void sendTelemetry("CONTEXT_ATTACHMENT", { path, bytes: file.content.length });
  };

  const contextBytes = useMemo(
    () => Object.values(attached).reduce((total, value) => total + value.length, 0),
    [attached],
  );
  const repoBytes = useMemo(
    () => files.reduce((total, file) => total + file.bytes, 0),
    [files],
  );

  const promptAgent = async () => {
    const prompt = draft.trim();
    if (!prompt || busy) return;
    setDraft("");
    setMessages((prev) => [...prev, { role: "user", content: prompt }]);
    setBusy("agent");
    setTurnarounds((count) => count + 1);
    if (isDemo) {
      window.setTimeout(() => {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content:
              "I would keep this surgical: compare the write endpoints. update and delete are audited, but create is only authenticated. Restore the missing audit decorator on create_ticket without changing its route, signature, or response shape.",
          },
        ]);
        setBusy(null);
      }, 450);
      return;
    }
    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${credentials!.token}`,
        },
        body: JSON.stringify({
          sessionId: credentials!.sessionId,
          messages: [...messages, { role: "user", content: prompt }],
          context: Object.entries(attached).map(([path, value]) => ({
            path,
            content: value,
          })),
        }),
      });
      if (!response.ok || !response.body) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error?.message ?? "the agent is unavailable");
      }
      setMessages((prev) => [...prev, { role: "assistant", content: "" }]);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const { text, reasoning } = streamDelta(line);
          if (!text && !reasoning) continue;
          setMessages((prev) => {
            const head = prev.slice(0, -1);
            const last = prev[prev.length - 1];
            return [
              ...head,
              {
                ...last,
                content: last.content + text,
                reasoning: (last.reasoning ?? "") + reasoning,
              },
            ];
          });
        }
      }
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const submit = async () => {
    setBusy("submit");
    if (isDemo) {
      window.setTimeout(() => {
        setResult({
          metrics: {
            score: 82,
            turnarounds,
            contextEfficiency: repoBytes ? contextBytes / repoBytes : 0,
            linesAdded: 3,
            linesRemoved: 4,
            filesChanged: 1,
            hiddenTestsPassed: 1,
            hiddenTestsTotal: 1,
          },
          hiddenTests: [{ name: "hidden audit trail invariant", passed: true }],
        });
        setBusy(null);
      }, 500);
      return;
    }
    try {
      const outcome = (await call(
        `/api/assessment/${credentials!.sessionId}/submit`,
        { method: "POST" },
      )) as SubmitResult;
      setResult(outcome);
      await refresh();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (!credentials && !isDemo) {
    return (
      <div className="bento rounded-3xl p-6">
        <h2 className="text-lg font-semibold tracking-tight">No live session</h2>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          A vibe coding run starts from the invite the employer generates. Open the link
          you received — it carries the session id and a one-session token — and the
          workspace below connects to the sandbox holding your checkout.
        </p>
        <p className="mt-3 font-mono text-xs text-neutral-500">
          /vibe-coding/run?session=…&amp;token=…
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-white/15 bg-white/[0.05] p-4 text-sm text-neutral-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{error}</span>
        </div>
      )}

      <div className="bento rounded-3xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-neutral-100">
              {session?.title ?? "loading the session…"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {session?.repository
                ? `${session.repository.label} · ${session.repository.mode}`
                : "no repository attached"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">{session?.status ?? "…"}</Badge>
            {session && <Badge>{session.policy.agentModelLabel}</Badge>}
            {session?.sandboxReady && <Badge>sandbox live</Badge>}
          </div>
        </div>
        {session?.brief && (
          <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
            {session.brief}
          </p>
        )}
        <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <Stat label="Turnarounds" value={String(turnarounds)} />
          <Stat
            label="Context efficiency"
            value={repoBytes ? `${((contextBytes / repoBytes) * 100).toFixed(0)}%` : "—"}
          />
          <Stat label="Files attached" value={String(Object.keys(attached).length)} />
          <Stat
            label="Tools"
            value={
              session
                ? Object.entries(session.policy.tools)
                    .filter(([, allowed]) => allowed)
                    .map(([tool]) => tool)
                    .join(", ") || "none"
                : "…"
            }
          />
        </dl>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="bento rounded-3xl p-4 lg:col-span-1">
          <h2 className="flex items-center gap-2 text-sm font-medium text-neutral-100">
            <FileCode className="h-4 w-4" aria-hidden />
            Checkout
          </h2>
          <ul className="scrollbar-thin-dark mt-3 max-h-[420px] space-y-1 overflow-y-auto pr-1">
            {files.map((file) => (
              <li key={file.path} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void openFile(file.path)}
                  className={`flex-1 truncate rounded-lg px-2 py-1.5 text-left font-mono text-[11px] transition ${
                    openPath === file.path
                      ? "bg-white/[0.08] text-neutral-50"
                      : "text-neutral-400 hover:bg-white/[0.04]"
                  }`}
                  title={file.path}
                >
                  {file.path}
                </button>
                <button
                  type="button"
                  onClick={() => void attach(file.path)}
                  className={`rounded-lg border px-1.5 py-1 text-[10px] transition ${
                    attached[file.path]
                      ? "border-white/25 bg-white/[0.08] text-neutral-100"
                      : "border-white/10 text-neutral-500 hover:text-neutral-300"
                  }`}
                  title="Attach this file to the agent's context"
                >
                  ctx
                </button>
              </li>
            ))}
            {files.length === 0 && (
              <li className="px-2 py-1.5 text-[11px] text-neutral-500">
                waiting for the sandbox…
              </li>
            )}
          </ul>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <div className="bento overflow-hidden rounded-3xl">
            <div className="flex items-center justify-between gap-3 border-b border-white/8 px-4 py-2.5">
              <span className="truncate font-mono text-xs text-muted-foreground">
                {openPath ?? "open a file"}
              </span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void saveFile()}
                disabled={!dirty || busy !== null}
              >
                <Save className="h-3.5 w-3.5" aria-hidden />
                {busy === "save" ? "saving…" : "Save to sandbox"}
              </Button>
            </div>
            <label className="sr-only" htmlFor="workspace-editor">
              File content
            </label>
            <textarea
              id="workspace-editor"
              value={content}
              spellCheck={false}
              onChange={(event) => {
                setContent(event.target.value);
                setDirty(true);
              }}
              className="scrollbar-thin-dark min-h-[360px] w-full resize-none bg-transparent px-4 py-4 font-mono text-xs leading-6 text-neutral-100 focus:outline-none"
            />
          </div>

          <div className="bento rounded-3xl p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-sm font-medium text-neutral-100">
                <FlaskConical className="h-4 w-4" aria-hidden />
                Submit for hidden tests
              </h2>
              <Button
                size="sm"
                onClick={() => void submit()}
                disabled={busy !== null || session?.status !== "RUNNING"}
              >
                {busy === "submit" ? "running…" : "Submit"}
              </Button>
            </div>
            {result ? (
              <div className="mt-4 space-y-2 text-sm">
                <p className="text-neutral-100">
                  Score: {result.metrics.score}/100 · hidden tests{" "}
                  {`${result.metrics.hiddenTestsPassed}/${result.metrics.hiddenTestsTotal}`} ·
                  diff{" "}
                  {result.metrics.filesChanged} files, +{result.metrics.linesAdded}/-
                  {result.metrics.linesRemoved}
                </p>
                <p className="text-xs text-muted-foreground">
                  {result.metrics.turnarounds} turnarounds ·{" "}
                  {(result.metrics.contextEfficiency * 100).toFixed(0)}% context efficiency
                </p>
                <ul className="space-y-1 font-mono text-[11px]">
                  {result.hiddenTests.map((test) => (
                    <li key={test.name} className="text-neutral-400">
                      {test.passed ? "pass" : "fail"} · {test.name}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mt-3 text-xs text-muted-foreground">
                Submitting runs the tests you never saw against your sandbox, measures the
                diff against the ingestion baseline, then destroys the environment.
              </p>
            )}
          </div>
        </div>

        <div className="bento flex min-h-[520px] flex-col rounded-3xl p-5 lg:col-span-2">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-white/20 bg-white/[0.08]">
              <Bot className="h-4 w-4 text-neutral-300" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-medium text-neutral-100">Agent</p>
              <p className="text-xs text-muted-foreground">
                {session?.policy.agentModelLabel ?? "…"}
              </p>
            </div>
          </div>

          <div
            ref={transcriptRef}
            className="scrollbar-thin-dark mt-4 flex-1 space-y-3 overflow-y-auto pr-1"
          >
            {messages.length === 0 && (
              <p className="text-xs text-muted-foreground">
                Attach the files the agent needs (the `ctx` buttons), then tell it what to
                change. Everything you send is measured.
              </p>
            )}
            {messages.map((message, index) => (
              <motion.div
                key={index}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={
                  message.role === "assistant"
                    ? "flex gap-2.5"
                    : "flex flex-row-reverse gap-2.5"
                }
              >
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/15 bg-white/[0.06]">
                  {message.role === "assistant" ? (
                    <Bot className="h-3.5 w-3.5 text-neutral-300" aria-hidden />
                  ) : (
                    <User className="h-3.5 w-3.5 text-neutral-400" aria-hidden />
                  )}
                </span>
                <div className="max-w-[85%] space-y-2">
                  {message.reasoning && (
                    <details className="rounded-2xl border border-white/8 bg-white/[0.02] px-3.5 py-2">
                      <summary className="cursor-pointer text-[11px] text-neutral-500">
                        thinking · {message.reasoning.length} chars
                      </summary>
                      <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-neutral-500">
                        {message.reasoning}
                      </p>
                    </details>
                  )}
                  <p className="whitespace-pre-wrap rounded-2xl border border-white/8 bg-white/[0.04] px-3.5 py-2.5 text-sm leading-relaxed text-neutral-100">
                    {message.content || (message.reasoning ? "thinking…" : "…")}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>

          <div className="mt-4 flex items-end gap-2 rounded-2xl border border-white/8 bg-white/[0.04] p-2 focus-within:border-accent/50">
            <label className="sr-only" htmlFor="agent-prompt">
              Prompt the agent
            </label>
            <textarea
              id="agent-prompt"
              rows={2}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void promptAgent();
                }
              }}
              placeholder="Constrain the agent: scope, tests first, no new dependencies…"
              className="min-h-[44px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-neutral-100 placeholder:text-neutral-600 focus:outline-none"
            />
            <Button
              size="sm"
              onClick={() => void promptAgent()}
              disabled={!draft.trim() || busy !== null}
            >
              {busy === "agent" ? "…" : "Send"}
              <CornerDownLeft className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Splits one AI SDK data-stream line into its answer and its reasoning. Reasoning-heavy
 * models emit minutes of thinking before the first answer token, so it is surfaced
 * instead of dropped: an apparently frozen workspace is worse than a verbose one.
 */
function streamDelta(line: string): { text: string; reasoning: string } {
  const empty = { text: "", reasoning: "" };
  if (!line.startsWith("data: ")) return empty;
  const body = line.slice(6).trim();
  if (!body || body === "[DONE]") return empty;
  try {
    const frame = JSON.parse(body) as { type?: string; delta?: string };
    if (frame.type === "text-delta") return { text: frame.delta ?? "", reasoning: "" };
    if (frame.type === "reasoning-delta") return { text: "", reasoning: frame.delta ?? "" };
    return empty;
  } catch {
    return empty;
  }
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
      <dt className="text-[10px] uppercase tracking-wide text-neutral-500">{label}</dt>
      <dd className="mt-0.5 truncate text-sm text-neutral-100">{value}</dd>
    </div>
  );
}
