import { describe, expect, it } from "vitest";
import { AppError } from "@/server/errors";
import { parseRepoUrl } from "@/server/repo/github";
import { quoteCommand, redactSecrets } from "@/server/sandbox/command";

describe("parseRepoUrl", () => {
  it("accepts https, ssh and shorthand forms", () => {
    expect(parseRepoUrl("https://github.com/vercel/next.js")).toEqual({
      owner: "vercel",
      repo: "next.js",
    });
    expect(parseRepoUrl("https://github.com/vercel/next.js.git")).toEqual({
      owner: "vercel",
      repo: "next.js",
    });
    expect(parseRepoUrl("git@github.com:vercel/ai.git")).toEqual({
      owner: "vercel",
      repo: "ai",
    });
    expect(parseRepoUrl("vercel/ai")).toEqual({ owner: "vercel", repo: "ai" });
  });

  it("rejects anything else", () => {
    expect(() => parseRepoUrl("https://example.com/not/a/repo/at/all")).toThrow(
      AppError,
    );
  });
});

describe("quoteCommand", () => {
  it("quotes arguments that could break out of the shell word", () => {
    expect(quoteCommand(["sh", "-c", "echo hi; rm -rf /"])).toBe(
      "sh -c 'echo hi; rm -rf /'",
    );
    expect(quoteCommand(["git", "checkout", "feature/a-b_c.1"])).toBe(
      "git checkout feature/a-b_c.1",
    );
  });

  it("escapes embedded single quotes", () => {
    expect(quoteCommand(["echo", "it's"])).toBe(`echo 'it'\\''s'`);
  });

  it("refuses an empty command", () => {
    expect(() => quoteCommand([])).toThrow();
  });
});

describe("redactSecrets", () => {
  it("hides tokens that could leak through clone output", () => {
    const redacted = redactSecrets(
      "fatal: could not read https://x-access-token:ghp_0123456789abcdefghij@github.com/acme/private.git",
    );
    expect(redacted).not.toContain("ghp_0123456789abcdefghij");
    expect(redacted).toContain("github.com/acme/private.git");
  });

  it("leaves ordinary output untouched", () => {
    expect(redactSecrets("2 files changed")).toBe("2 files changed");
  });
});
