"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Bot, CornerDownLeft, Lightbulb, Play, User } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Meter } from "@/components/ui/meter";

type Message = { role: "judge" | "candidate"; content: string };

type CandidateProblem = {
  title: string;
  difficulty: string;
  statement: string;
  constraints: string[];
};

type SessionCredentials = { sessionId: string; token: string | null };

const fallbackProblem: CandidateProblem = {
  title: "Streaming median under a sliding window",
  difficulty: "Senior · adaptive",
  statement:
    "You receive an infinite stream of integers and a window size k. After each arrival, report the median of the last k values. Aim for O(log k) amortised per update and O(k) memory. State your invariants before you code.",
  constraints: ["1 ≤ k ≤ 10^5", "|x| ≤ 10^9", "Up to 10^7 arrivals"],
};

const openingMessages: Message[] = [
  {
    role: "judge",
    content:
      "Let's start with the shape of the solution, not the code. What data structure keeps a median cheap under insertions, and what breaks when the window also evicts values?",
  },
];

const initialCode = `class SlidingMedian:
    def __init__(self, k: int):
        self.k = k
        self.lo = []   # max-heap (negated)
        self.hi = []   # min-heap
        # invariant: len(live(lo)) - len(live(hi)) in {0, 1}

    def push(self, x: int) -> float:
        ...
`;

export function JudgeWorkspace() {
  const [messages, setMessages] = useState<Message[]>(openingMessages);
  const [credentials, setCredentials] = useState<SessionCredentials | null>(null);
  const [problem, setProblem] = useState<CandidateProblem>(fallbackProblem);
  const [draft, setDraft] = useState("");
  const [thinking, setThinking] = useState(false);
  const [hintIndex, setHintIndex] = useState(0);
  const [code, setCode] = useState(initialCode);
  const [difficulty, setDifficulty] = useState(64);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    async function createJudgeSession() {
      setError(null);
      try {
        const response = await fetch("/api/assessment", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            assessmentId: "seed-judge-assessment",
            candidateEmail: "judge-candidate@viberank.local",
            candidateName: "Demo Candidate",
          }),
        });
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload?.error?.message ?? "Unable to create judge session");
        }
        const session = payload.data as {
          sessionId: string;
          candidateToken: string | null;
        };
        if (cancelled) return;
        setCredentials({ sessionId: session.sessionId, token: session.candidateToken });

        const viewResponse = await fetch(
          `/api/assessment?sessionId=${encodeURIComponent(session.sessionId)}`,
          {
            headers: session.candidateToken
              ? { authorization: `Bearer ${session.candidateToken}` }
              : undefined,
          },
        );
        const viewPayload = await viewResponse.json();
        if (!viewResponse.ok) {
          throw new Error(viewPayload?.error?.message ?? "Unable to load judge problem");
        }
        const candidateProblem = viewPayload.data.problem as
          | {
              title: string;
              difficulty: string;
              statement: string;
            }
          | null;
        if (candidateProblem && !cancelled) {
          setProblem({
            title: candidateProblem.title,
            difficulty: `${candidateProblem.difficulty.toLowerCase()} · adaptive`,
            statement: candidateProblem.statement,
            constraints: [],
          });
          setMessages([
            {
              role: "judge",
              content:
                "Commençons par l'approche, pas par le code. Quelle structure de données ou invariant utiliserais-tu, et quelle complexité vises-tu ?",
            },
          ]);
        }
      } catch (cause) {
        if (!cancelled) setError((cause as Error).message);
      }
    }

    void createJudgeSession();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({
      top: listRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, thinking]);

  const sendToJudge = async (value: string, hint = false) => {
    if (!credentials || thinking) return;
    setMessages((prev) => [...prev, { role: "candidate", content: value }]);
    setThinking(true);
    setError(null);
    if (hint) {
      setHintIndex((index) => index + 1);
      setDifficulty((prev) => Math.max(20, prev - 9));
    } else {
      setDifficulty((prev) => Math.min(96, prev + 7));
    }

    try {
      const response = await fetch("/api/judge", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(credentials.token ? { authorization: `Bearer ${credentials.token}` } : {}),
        },
        body: JSON.stringify({
          sessionId: credentials.sessionId,
          message: value,
          code,
        }),
      });
      if (!response.ok || !response.body) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error?.message ?? "The judge is unavailable");
      }

      setMessages((prev) => [...prev, { role: "judge", content: "" }]);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const text = streamDelta(line);
          if (!text) continue;
          setMessages((prev) => {
            const head = prev.slice(0, -1);
            const last = prev[prev.length - 1];
            return [...head, { ...last, content: last.content + text }];
          });
        }
      }
    } catch (cause) {
      setError((cause as Error).message);
      setMessages((prev) => [
        ...prev,
        {
          role: "judge",
          content:
            "Je n'arrive pas à joindre le judge pour l'instant. Vérifie la configuration LLM côté serveur, puis réessaie.",
        },
      ]);
    } finally {
      setThinking(false);
    }
  };

  const send = () => {
    const value = draft.trim();
    if (!value || thinking) return;
    setDraft("");
    void sendToJudge(value);
  };

  const askHint = () => {
    const lastCandidateTurn =
      [...messages].reverse().find((message) => message.role === "candidate")?.content ||
      draft.trim() ||
      "Je suis bloqué.";
    void sendToJudge(
      `Je demande un indice conceptuel. Voici mon dernier raisonnement à prendre en compte : ${lastCandidateTurn}`,
      true,
    );
  };

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="bento flex min-h-[560px] flex-col rounded-3xl p-5  lg:col-span-2">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-white/20 bg-white/[0.08]">
              <Bot className="h-4 w-4 text-neutral-300" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-medium text-neutral-100">Judge</p>
              <p className="text-xs text-muted-foreground">
                Severity: balanced
              </p>
            </div>
          </div>
          <Badge tone="neutral">{problem.difficulty}</Badge>
        </div>

        <div
          ref={listRef}
          className="scrollbar-thin-dark mt-4 flex-1 space-y-3 overflow-y-auto pr-1"
        >
          {error ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-xs text-destructive">
              {error}
            </div>
          ) : null}
          <div className="rounded-2xl border border-white/8 bg-white/[0.04] p-4">
            <p className="text-sm font-medium text-neutral-100">{problem.title}</p>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {problem.statement}
            </p>
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {problem.constraints.map((constraint) => (
                <li key={constraint}>
                  <Badge>
                    <span className="font-mono text-[11px]">{constraint}</span>
                  </Badge>
                </li>
              ))}
            </ul>
          </div>

          <AnimatePresence initial={false}>
            {messages.map((message, index) => (
              <motion.div
                key={`${index}-${message.content.slice(0, 12)}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className={
                  message.role === "judge"
                    ? "flex gap-2.5"
                    : "flex flex-row-reverse gap-2.5"
                }
              >
                <span
                  className={
                    message.role === "judge"
                      ? "mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/20 bg-white/[0.08]"
                      : "mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/5"
                  }
                >
                  {message.role === "judge" ? (
                    <Bot className="h-3.5 w-3.5 text-neutral-300" aria-hidden />
                  ) : (
                    <User className="h-3.5 w-3.5 text-neutral-400" aria-hidden />
                  )}
                </span>
                <p
                  className={
                    message.role === "judge"
                      ? "max-w-[85%] rounded-2xl rounded-tl-sm border border-white/8 bg-white/[0.04] px-3.5 py-2.5 text-sm leading-relaxed text-neutral-100"
                      : "max-w-[85%] rounded-2xl rounded-tr-sm border border-white/15 bg-white/[0.06] px-3.5 py-2.5 text-sm leading-relaxed text-neutral-50"
                  }
                >
                  {message.content}
                </p>
              </motion.div>
            ))}
          </AnimatePresence>

          {thinking && (
            <div className="flex items-center gap-2 pl-10 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-neutral-300 animate-pulse-soft" />
              the judge is reading your reasoning…
            </div>
          )}
        </div>

        <div className="mt-4">
          <label className="sr-only" htmlFor="judge-reply">
            Reply to the judge
          </label>
          <div className="flex items-end gap-2 rounded-2xl border border-white/8 bg-white/[0.04] p-2 focus-within:border-accent/50">
            <textarea
              id="judge-reply"
              rows={2}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  send();
                }
              }}
              placeholder="Explain your invariant, then defend the complexity…"
              className="min-h-[44px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-neutral-100 placeholder:text-neutral-600 focus:outline-none"
            />
            <Button
              size="sm"
              onClick={send}
              disabled={!credentials || !draft.trim() || thinking}
            >
              Send
              <CornerDownLeft className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={askHint}
              disabled={!credentials || thinking}
            >
              <Lightbulb className="h-3.5 w-3.5" aria-hidden />
              Ask for a hint
            </Button>
            <span className="text-[11px] text-muted-foreground">
              Hints used: {hintIndex}
            </span>
          </div>
        </div>
      </div>

      <div className="lg:col-span-3 space-y-4">
        <div className="bento overflow-hidden rounded-3xl ">
          <div className="flex items-center justify-between gap-3 border-b border-white/8 px-4 py-2.5">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-neutral-700" />
              <span className="h-2.5 w-2.5 rounded-full bg-neutral-600" />
              <span className="h-2.5 w-2.5 rounded-full bg-neutral-500" />
              <span className="ml-3 font-mono text-xs text-muted-foreground">
                sliding_median.py
              </span>
            </div>
            <Button size="sm" variant="secondary">
              <Play className="h-3.5 w-3.5" aria-hidden />
              Run hidden tests
            </Button>
          </div>
          <div className="flex">
            <div
              aria-hidden
              className="select-none border-r border-white/8 bg-white/[0.02] px-3 py-4 text-right font-mono text-xs leading-6 text-neutral-600"
            >
              {code.split("\n").map((_, index) => (
                <div key={index}>{index + 1}</div>
              ))}
            </div>
            <label className="sr-only" htmlFor="judge-code">
              Solution code
            </label>
            <textarea
              id="judge-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              spellCheck={false}
              className="scrollbar-thin-dark min-h-[340px] flex-1 resize-none bg-transparent px-4 py-4 font-mono text-xs leading-6 text-neutral-100 focus:outline-none"
            />
          </div>
        </div>

        <div className="bento rounded-3xl p-5 ">
          <h2 className="text-sm font-medium text-neutral-100">
            Live examination signals
          </h2>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <Meter
              label="Adaptive difficulty"
              value={difficulty}
              valueLabel={`${difficulty}/100`}
              tone="neutral"
              hint="Raised when you answer cleanly, lowered when you take hints."
            />
            <Meter
              label="Reasoning coverage"
              value={Math.min(
                100,
                messages.filter((m) => m.role === "candidate").length * 22,
              )}
              valueLabel={`${messages.filter((m) => m.role === "candidate").length} turns`}
              tone="dim"
              hint="Share of the rubric's expected reasoning steps observed so far."
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function streamDelta(line: string): string {
  if (!line.startsWith("data: ")) return "";
  const body = line.slice(6).trim();
  if (!body || body === "[DONE]") return "";
  try {
    const frame = JSON.parse(body) as { type?: string; delta?: string; text?: string };
    if (frame.type === "text-delta") return frame.delta ?? "";
    if (frame.type === "text") return frame.text ?? "";
    return "";
  } catch {
    return "";
  }
}
