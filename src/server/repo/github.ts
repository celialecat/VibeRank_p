import { Octokit } from "@octokit/rest";
import { AppError } from "@/server/errors";

export type RepoCoordinates = { owner: string; repo: string };

/** Parses `https://github.com/owner/repo(.git)` or `owner/repo`. */
export function parseRepoUrl(gitUrl: string): RepoCoordinates {
  const cleaned = gitUrl.trim().replace(/\.git$/, "");
  const fromUrl = cleaned.match(/github\.com[/:]([^/]+)\/([^/]+)$/);
  if (fromUrl) return { owner: fromUrl[1], repo: fromUrl[2] };
  const shorthand = cleaned.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (shorthand) return { owner: shorthand[1], repo: shorthand[2] };
  throw new AppError("invalid_repo_url", `Cannot parse repository URL: ${gitUrl}`);
}

export function createOctokit(token?: string): Octokit {
  return new Octokit({ auth: token, request: { timeout: 15_000 } });
}

/**
 * Resolves a branch/tag into an immutable commit sha so every candidate gets a
 * byte-identical tree, and fails fast when the token cannot see the repository.
 */
export async function resolveCommitSha(
  gitUrl: string,
  ref: string | null,
  token?: string,
): Promise<string> {
  const { owner, repo } = parseRepoUrl(gitUrl);
  const octokit = createOctokit(token);
  try {
    if (ref) {
      const { data } = await octokit.repos.getCommit({ owner, repo, ref });
      return data.sha;
    }
    const { data: repository } = await octokit.repos.get({ owner, repo });
    const { data } = await octokit.repos.getCommit({
      owner,
      repo,
      ref: repository.default_branch,
    });
    return data.sha;
  } catch (cause) {
    throw new AppError(
      "repo_unreachable",
      `Cannot resolve ${owner}/${repo}@${ref ?? "default"} — check the repository and installation token`,
      502,
      undefined,
      { cause },
    );
  }
}

export async function listRepositoryFiles(
  gitUrl: string,
  commitSha: string,
  token?: string,
): Promise<{ path: string; size: number }[]> {
  const { owner, repo } = parseRepoUrl(gitUrl);
  const octokit = createOctokit(token);
  const { data } = await octokit.git.getTree({
    owner,
    repo,
    tree_sha: commitSha,
    recursive: "true",
  });
  return data.tree
    .filter((entry) => entry.type === "blob" && typeof entry.path === "string")
    .map((entry) => ({ path: entry.path as string, size: entry.size ?? 0 }));
}

export async function readRepositoryFile(
  gitUrl: string,
  commitSha: string,
  path: string,
  token?: string,
): Promise<string> {
  const { owner, repo } = parseRepoUrl(gitUrl);
  const octokit = createOctokit(token);
  const { data } = await octokit.repos.getContent({
    owner,
    repo,
    path,
    ref: commitSha,
  });
  if (Array.isArray(data) || data.type !== "file" || !("content" in data)) {
    throw new AppError("not_a_file", `${path} is not a file blob`);
  }
  return Buffer.from(data.content, "base64").toString("utf8");
}
