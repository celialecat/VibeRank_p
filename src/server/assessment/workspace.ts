import { AppError, ConflictError } from "@/server/errors";
import { assertSessionActive } from "@/server/assessment/lifecycle";
import { loadSandboxContext } from "@/server/assessment/service";

/** Enough to navigate a real repository, small enough to stay a single JSON response. */
const MAX_LISTED_FILES = 400;
const MAX_FILE_BYTES = 200_000;

export type WorkspaceEntry = { path: string; bytes: number };

/**
 * Lists the candidate's checkout from inside the sandbox. `.git` is hidden: the baseline
 * commit made at ingestion contains the pre-sabotage state for curated missions, so an
 * accessible history would hand over the answer.
 */
export async function listWorkspace(sessionId: string): Promise<WorkspaceEntry[]> {
  const { session, adapter, handle } = await loadSandboxContext(sessionId);
  await assertSessionActive(session);
  const result = await adapter.exec(
    handle,
    [
      "sh",
      "-c",
      // BusyBox find has no -printf, so sizes come from `wc -c` on the listed paths.
      `find . -type f -not -path './.git/*' -not -path './node_modules/*' ` +
        `-not -path './.venv/*' | head -n ${MAX_LISTED_FILES} | xargs -r wc -c`,
    ],
    { cwd: handle.workdir, timeoutMs: 20_000 },
  );
  if (result.exitCode !== 0) {
    throw new AppError("workspace_unreadable", "Could not list the workspace", 502, {
      stderr: result.stderr.slice(0, 500),
    });
  }
  return result.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      // `wc -c` output: "  123 ./src/router.js", plus a trailing "total" line.
      const [bytes, ...rest] = line.split(/\s+/);
      return { path: rest.join(" ").replace(/^\.\//, ""), bytes: Number(bytes) };
    })
    .filter((entry) => entry.path.length > 0 && entry.path !== "total")
    .sort((a, b) => a.path.localeCompare(b.path));
}

export async function readWorkspaceFile(
  sessionId: string,
  path: string,
): Promise<{ path: string; content: string }> {
  const relative = safeRelativePath(path);
  const { session, adapter, handle } = await loadSandboxContext(sessionId);
  await assertSessionActive(session);
  const content = await adapter.readFile(handle, `${handle.workdir}/${relative}`);
  if (content.length > MAX_FILE_BYTES) {
    throw new AppError("file_too_large", `${relative} is too large to open`, 413);
  }
  return { path: relative, content };
}

export async function writeWorkspaceFile(
  sessionId: string,
  path: string,
  content: string,
): Promise<{ path: string; bytes: number }> {
  const relative = safeRelativePath(path);
  if (content.length > MAX_FILE_BYTES) {
    throw new AppError("file_too_large", `${relative} exceeds the write limit`, 413);
  }
  const { session, adapter, handle } = await loadSandboxContext(sessionId);
  await assertSessionActive(session);
  await adapter.writeFile(handle, `${handle.workdir}/${relative}`, content);
  return { path: relative, bytes: content.length };
}

/**
 * Rejects absolute paths and any `..` segment. Without this the candidate (or an agent
 * acting for them) could read the hidden test fixtures mounted outside the checkout.
 */
function safeRelativePath(path: string): string {
  const trimmed = path.replace(/^\.\//, "");
  const segments = trimmed.split("/");
  if (
    trimmed.length === 0 ||
    trimmed.startsWith("/") ||
    segments.some((segment) => segment === ".." || segment === ".git")
  ) {
    throw new ConflictError(`Path ${path} is outside the workspace`);
  }
  return trimmed;
}
