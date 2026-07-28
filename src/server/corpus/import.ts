import { readFile, readdir, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { prisma } from "@/lib/prisma";
import {
  type BankProblem,
  type BankRepoMission,
  fromGithubPr,
  fromMutation,
  fromOpenDataset,
  fromResearchPaper,
  fromSyntheticEvol,
} from "@/server/corpus/normalise";

export type ImportReport = {
  origin: string;
  imported: number;
  skipped: { ref: string; reason: string }[];
};

/**
 * Idempotent upserts keyed on `slug`, so re-running an import after regenerating a
 * corpus updates the bank instead of duplicating it.
 */
export async function upsertProblems(problems: BankProblem[]): Promise<number> {
  for (const problem of problems) {
    const { slug, ...rest } = problem;
    await prisma.judgeProblem.upsert({
      where: { slug },
      create: { slug, ...rest },
      update: rest,
    });
  }
  return problems.length;
}

export async function upsertRepoMissions(missions: BankRepoMission[]): Promise<number> {
  for (const mission of missions) {
    const { slug, ...rest } = mission;
    await prisma.curatedRepository.upsert({
      where: { slug },
      create: { slug, ...rest },
      update: rest,
    });
  }
  return missions.length;
}

type Loader = (raw: unknown) => BankProblem;

const PROBLEM_LOADERS: Record<string, Loader> = {
  OPEN_DATASET: fromOpenDataset,
  SYNTHETIC_EVOL: fromSyntheticEvol,
  RESEARCH_PAPER: fromResearchPaper,
};

/**
 * Reads one corpus file and imports the problems it contains. A record that fails its
 * schema is reported and skipped: one malformed entry must not abort a 250-problem file.
 */
export async function importProblemFile({
  path,
  origin,
  pick,
}: {
  path: string;
  origin: keyof typeof PROBLEM_LOADERS;
  /** Where the array lives in a wrapper object (branch 4 nests under `generated`). */
  pick?: string;
}): Promise<ImportReport> {
  const loader = PROBLEM_LOADERS[origin];
  const records = await readRecords(path, pick);
  const problems: BankProblem[] = [];
  const skipped: ImportReport["skipped"] = [];
  const seen = new Set<string>();
  for (const [index, record] of records.entries()) {
    try {
      const problem = loader(record);
      // Two dataset rows can normalise to the same slug (same source id, same first
      // line); keeping the first is better than letting the upserts fight each other.
      if (seen.has(problem.slug)) {
        skipped.push({ ref: problem.slug, reason: "duplicate slug in file" });
        continue;
      }
      seen.add(problem.slug);
      problems.push(problem);
    } catch (error) {
      skipped.push({
        ref: `${basename(path)}#${index}`,
        reason: error instanceof Error ? error.message.slice(0, 200) : "unknown",
      });
    }
  }
  return { origin, imported: await upsertProblems(problems), skipped };
}

/** Branch 1: a directory of `<owner>__<repo>__pr<N>.json` files. */
export async function importGithubPrDirectory(dir: string): Promise<ImportReport> {
  const entries = (await readdir(dir)).filter((name) => name.endsWith(".json"));
  const missions: BankRepoMission[] = [];
  const skipped: ImportReport["skipped"] = [];
  for (const name of entries) {
    try {
      const raw = JSON.parse(await readFile(join(dir, name), "utf8"));
      missions.push(fromGithubPr(raw));
    } catch (error) {
      skipped.push({
        ref: name,
        reason: error instanceof Error ? error.message.slice(0, 200) : "unknown",
      });
    }
  }
  return {
    origin: "GITHUB_PR",
    imported: await upsertRepoMissions(missions),
    skipped,
  };
}

/**
 * Branch 2: a directory of mutant workspaces, each holding `MUTATION.json`, `TICKET.md`
 * and the mutated tree. Only calibrated mutants are imported — `fromMutation` throws on
 * anything the validation pipeline rejected or quarantined.
 */
export async function importMutationDirectory(dir: string): Promise<ImportReport> {
  const entries = await readdir(dir, { withFileTypes: true });
  const missions: BankRepoMission[] = [];
  const skipped: ImportReport["skipped"] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const workspace = join(dir, entry.name);
    try {
      const mutation = JSON.parse(
        await readFile(join(workspace, "MUTATION.json"), "utf8"),
      );
      const ticket = await readFile(join(workspace, "TICKET.md"), "utf8");
      const files = await collectTree(workspace);
      missions.push(
        fromMutation({
          mutation,
          ticket,
          files,
          testCommand: "python -m pytest -q",
        }),
      );
    } catch (error) {
      skipped.push({
        ref: entry.name,
        reason: error instanceof Error ? error.message.slice(0, 200) : "unknown",
      });
    }
  }
  return {
    origin: "MUTATION_SABOTAGE",
    imported: await upsertRepoMissions(missions),
    skipped,
  };
}

const SKIP_DIRECTORIES = new Set([
  "__pycache__",
  ".pytest_cache",
  ".git",
  ".venv",
  "node_modules",
]);
const MAX_FILE_BYTES = 256 * 1024;

/** Walks a mutant workspace into the `{ path: contents }` shape the sandbox seeds from. */
async function collectTree(root: string, prefix = ""): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (SKIP_DIRECTORIES.has(entry.name)) continue;
      Object.assign(files, await collectTree(root, relative));
      continue;
    }
    if (entry.name === "MUTATION.json") continue;
    const absolute = join(root, relative);
    const info = await stat(absolute);
    if (info.size > MAX_FILE_BYTES) continue;
    files[relative] = await readFile(absolute, "utf8");
  }
  return files;
}

async function readRecords(path: string, pick?: string): Promise<unknown[]> {
  const text = await readFile(path, "utf8");
  if (path.endsWith(".jsonl")) {
    return text
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line));
  }
  const parsed: unknown = JSON.parse(text);
  if (Array.isArray(parsed)) return parsed;
  if (pick && typeof parsed === "object" && parsed !== null) {
    const value = (parsed as Record<string, unknown>)[pick];
    if (Array.isArray(value)) return value;
  }
  throw new Error(
    `${path} is not an array${pick ? ` and has no array at "${pick}"` : ""}`,
  );
}
