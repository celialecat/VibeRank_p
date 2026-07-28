import { readFile } from "node:fs/promises";
import path from "node:path";
import { simpleGit } from "simple-git";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/server/errors";
import { countSecretHits } from "@/server/repo/sanitizer";

const MAX_FILE_BYTES = 120_000;
const MAX_FILES = 400;
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next"]);

export type PlantedFlaw = {
  id: string;
  kind: "vulnerability" | "legacy" | "architecture" | "performance";
  path: string;
  description: string;
};

/**
 * Builds a PLATFORM_CURATED entry from a local checkout. `simple-git` gives us the
 * tracked file list (so ignored artefacts never enter the bank) and the commit the
 * exercise was captured at.
 *
 * Run from the curation CLI, never from a request path.
 */
export async function importCuratedRepository({
  slug,
  title,
  track,
  brief,
  checkoutDir,
  plantedFlaws,
  hiddenTests,
  setupCommand,
  testCommand,
}: {
  slug: string;
  title: string;
  track: string;
  brief: string;
  checkoutDir: string;
  plantedFlaws: PlantedFlaw[];
  hiddenTests?: { name: string; command: string }[];
  setupCommand?: string;
  testCommand?: string;
}): Promise<{ slug: string; files: number; commit: string }> {
  const git = simpleGit(checkoutDir);
  if (!(await git.checkIsRepo())) {
    throw new AppError("not_a_repo", `${checkoutDir} is not a git checkout`);
  }
  const commit = (await git.revparse(["HEAD"])).trim();
  const tracked = (await git.raw(["ls-files", "-z"]))
    .split("\0")
    .filter((entry) => entry.length > 0)
    .filter((entry) => !entry.split("/").some((part) => SKIP_DIRS.has(part)));

  if (tracked.length > MAX_FILES) {
    throw new AppError(
      "curated_repo_too_large",
      `${tracked.length} tracked files exceeds the ${MAX_FILES} file bank limit`,
    );
  }

  const files: Record<string, string> = {};
  for (const relativePath of tracked) {
    const absolute = path.join(checkoutDir, relativePath);
    const content = await readFile(absolute, "utf8").catch(() => null);
    if (content === null || Buffer.byteLength(content, "utf8") > MAX_FILE_BYTES) {
      continue;
    }
    // A curated exercise is shipped to every candidate: it must carry no real secret.
    if (countSecretHits(content) > 0) {
      throw new AppError(
        "curated_repo_has_secrets",
        `${relativePath} still contains something that looks like a credential`,
      );
    }
    files[relativePath] = content;
  }

  await prisma.curatedRepository.upsert({
    where: { slug },
    create: {
      slug,
      title,
      track,
      brief,
      files,
      plantedFlaws,
      hiddenTests: hiddenTests ?? [],
      setupCommand,
      testCommand,
    },
    update: {
      title,
      track,
      brief,
      files,
      plantedFlaws,
      hiddenTests: hiddenTests ?? [],
      setupCommand,
      testCommand,
    },
  });

  return { slug, files: Object.keys(files).length, commit };
}
