import "dotenv/config";
import {
  importGithubPrDirectory,
  importMutationDirectory,
  importProblemFile,
  type ImportReport,
} from "../src/server/corpus/import";

/**
 * CLI that fills the problem bank from the Problem Generation Engine corpora.
 *
 *   npx tsx scripts/import-corpus.ts \
 *     --dataset  /path/to/open-datasets.jsonl \
 *     --evol     /path/to/evol.json \
 *     --research /path/to/arxiv.json \
 *     --prs      /path/to/pr-directory \
 *     --mutants  /path/to/mutant-directory
 *
 * Every flag is optional and repeatable, so a single origin can be refreshed alone.
 */
type Flag = "dataset" | "evol" | "research" | "prs" | "mutants";

function parseArgs(argv: string[]): Map<Flag, string[]> {
  const args = new Map<Flag, string[]>();
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) continue;
    const flag = token.slice(2) as Flag;
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) {
      throw new Error(`Flag ${token} needs a path`);
    }
    args.set(flag, [...(args.get(flag) ?? []), value]);
    index += 1;
  }
  return args;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.size === 0) {
    throw new Error("Nothing to import: pass at least one of --dataset --evol --research --prs --mutants");
  }
  const reports: ImportReport[] = [];

  for (const path of args.get("dataset") ?? []) {
    reports.push(await importProblemFile({ path, origin: "OPEN_DATASET" }));
  }
  for (const path of args.get("evol") ?? []) {
    reports.push(
      await importProblemFile({ path, origin: "SYNTHETIC_EVOL", pick: "generated" }),
    );
  }
  for (const path of args.get("research") ?? []) {
    reports.push(
      await importProblemFile({ path, origin: "RESEARCH_PAPER", pick: "problems" }),
    );
  }
  for (const path of args.get("prs") ?? []) {
    reports.push(await importGithubPrDirectory(path));
  }
  for (const path of args.get("mutants") ?? []) {
    reports.push(await importMutationDirectory(path));
  }

  for (const report of reports) {
    console.log(`${report.origin}: ${report.imported} imported, ${report.skipped.length} skipped`);
    for (const skip of report.skipped.slice(0, 5)) {
      console.log(`  - ${skip.ref}: ${skip.reason}`);
    }
    if (report.skipped.length > 5) {
      console.log(`  … and ${report.skipped.length - 5} more`);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
