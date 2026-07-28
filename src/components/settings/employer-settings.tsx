"use client";

import { motion } from "framer-motion";
import {
  Bot,
  Check,
  Globe,
  ScrollText,
  SlidersHorizontal,
  SquareTerminal,
  Wrench,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BentoCard } from "@/components/ui/bento-card";
import { cn } from "@/lib/utils";

const models = [
  {
    id: "claude-sonnet",
    name: "Claude 3.5 Sonnet",
    vendor: "Anthropic",
    note: "Strongest at large-diff review and instruction following.",
  },
  {
    id: "gpt-4o",
    name: "GPT-4o",
    vendor: "OpenAI",
    note: "Fast multimodal runs; good default for mixed tracks.",
  },
  {
    id: "deepseek-coder",
    name: "DeepSeek Coder V2",
    vendor: "DeepSeek",
    note: "Cost-efficient, strong on algorithmic code generation.",
  },
  {
    id: "byo",
    name: "Bring your own endpoint",
    vendor: "Custom",
    note: "Route through your own gateway or Azure/Bedrock deployment.",
  },
];

const toolCatalog = [
  {
    id: "terminal",
    name: "Terminal",
    icon: SquareTerminal,
    detail: "Shell access inside the sandbox (build, test, git).",
    defaultOn: true,
  },
  {
    id: "browser",
    name: "Web browser",
    icon: Globe,
    detail: "Documentation lookups. Domain allow-list enforced by the proxy.",
    defaultOn: false,
  },
  {
    id: "linter",
    name: "Linter & formatter",
    icon: ScrollText,
    detail: "Static analysis feedback loop available to the agent.",
    defaultOn: true,
  },
  {
    id: "package-install",
    name: "Package installation",
    icon: Wrench,
    detail: "Allow new dependencies to be added during the exercise.",
    defaultOn: false,
  },
];

const severityLabels = [
  "Supportive screening",
  "Standard interview",
  "Balanced",
  "Demanding",
  "Hostile staff bar",
];

export function EmployerSettings() {
  const [model, setModel] = useState("claude-sonnet");
  const [tools, setTools] = useState<Record<string, boolean>>(
    Object.fromEntries(toolCatalog.map((tool) => [tool.id, tool.defaultOn])),
  );
  const [severity, setSeverity] = useState(2);
  const [hintBudget, setHintBudget] = useState(3);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <BentoCard className="p-6 lg:col-span-2">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-accent" aria-hidden />
          <h2 className="text-lg font-semibold tracking-tight">
            Assistant model
          </h2>
        </div>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Used by the candidate&apos;s agent during vibe coding exercises.
        </p>

        <div
          role="radiogroup"
          aria-label="Assistant model"
          className="mt-5 grid gap-2.5 sm:grid-cols-2"
        >
          {models.map((item) => {
            const selected = model === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setModel(item.id)}
                className={cn(
                  "relative cursor-pointer rounded-2xl border p-4 text-left transition-all duration-200 ease-expo",
                  selected
                    ? "border-white/25 bg-white/10"
                    : "border-white/8 bg-white/[0.03] hover:border-white/16 hover:bg-white/[0.06]",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-neutral-100">
                      {item.name}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {item.vendor}
                    </p>
                  </div>
                  {selected && (
                    <motion.span
                      initial={{ scale: 0.7, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.2 }}
                      className="grid h-5 w-5 place-items-center rounded-full bg-accent text-black"
                    >
                      <Check className="h-3 w-3" aria-hidden />
                    </motion.span>
                  )}
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
                  {item.note}
                </p>
              </button>
            );
          })}
        </div>

        <div className="mt-8 flex items-center gap-2">
          <Wrench className="h-4 w-4 text-accent" aria-hidden />
          <h2 className="text-lg font-semibold tracking-tight">
            Allowed tools
          </h2>
        </div>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Blocked tools are removed from the agent&apos;s tool list and enforced
          at the gateway, not just hidden in the UI.
        </p>

        <ul className="mt-5 space-y-2.5">
          {toolCatalog.map((tool) => {
            const enabled = tools[tool.id];
            return (
              <li
                key={tool.id}
                className="flex items-center gap-4 rounded-2xl border border-white/8 bg-white/[0.03] p-4"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/5">
                  <tool.icon className="h-4 w-4 text-neutral-400" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-neutral-100">
                    {tool.name}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {tool.detail}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={`${tool.name} allowed`}
                  onClick={() =>
                    setTools((prev) => ({ ...prev, [tool.id]: !prev[tool.id] }))
                  }
                  className={cn(
                    "relative h-7 w-12 shrink-0 cursor-pointer rounded-full border transition-colors duration-200",
                    enabled
                      ? "border-white/30 bg-white/80"
                      : "border-white/10 bg-white/8",
                  )}
                >
                  <motion.span
                    layout
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className={cn(
                      "absolute top-1/2 h-5 w-5 -translate-y-1/2 rounded-full",
                      enabled ? "left-6 bg-accent" : "left-1 bg-slate-400",
                    )}
                  />
                </button>
              </li>
            );
          })}
        </ul>
      </BentoCard>

      <BentoCard className="p-6">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-neutral-300" aria-hidden />
          <h2 className="text-lg font-semibold tracking-tight">AI Judge</h2>
        </div>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Severity shapes the system prompt, hint policy and score curve.
        </p>

        <div className="mt-6">
          <label
            htmlFor="severity"
            className="flex items-baseline justify-between gap-3 text-sm font-medium text-neutral-100"
          >
            Severity
            <Badge tone="neutral">{severityLabels[severity]}</Badge>
          </label>
          <input
            id="severity"
            type="range"
            min={0}
            max={4}
            step={1}
            value={severity}
            onChange={(event) => setSeverity(Number(event.target.value))}
            className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-white"
          />
          <div className="mt-2 flex justify-between text-[10px] text-muted-foreground">
            <span>lenient</span>
            <span>brutal</span>
          </div>
        </div>

        <div className="mt-7">
          <label
            htmlFor="hints"
            className="flex items-baseline justify-between gap-3 text-sm font-medium text-neutral-100"
          >
            Hint budget
            <span className="font-mono text-sm">{hintBudget}</span>
          </label>
          <input
            id="hints"
            type="range"
            min={0}
            max={6}
            step={1}
            value={hintBudget}
            onChange={(event) => setHintBudget(Number(event.target.value))}
            className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-white"
          />
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Each hint taken is recorded in the hidden report and lowers the
            adaptive difficulty score.
          </p>
        </div>

        <div className="mt-8 rounded-2xl border border-white/8 bg-white/[0.03] p-4">
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-neutral-600">
            Effective policy
          </p>
          <pre className="mt-2.5 overflow-x-auto font-mono text-[11px] leading-relaxed text-neutral-400">
{JSON.stringify(
  {
    agentModel: model,
    tools: Object.entries(tools)
      .filter(([, enabled]) => enabled)
      .map(([id]) => id),
    judge: { severity: severityLabels[severity], hintBudget },
  },
  null,
  2,
)}
          </pre>
        </div>

        <Button className="mt-5 w-full">Save configuration</Button>
      </BentoCard>
    </div>
  );
}
