import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { ForbiddenError } from "@/server/errors";
import {
  isEmployer,
  mintSessionToken,
  requireEmployer,
  requireSessionAccess,
} from "@/server/auth";

const EMPLOYER = "employer-token-long-enough";
const SESSION = "session-secret-long-enough";

function req(token?: string): Request {
  return new Request("https://viberank.test/api/x", {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

function withEnv(env: Record<string, string | undefined>, run: () => void): void {
  const saved = { ...process.env };
  Object.assign(process.env, env);
  try {
    run();
  } finally {
    process.env = saved;
  }
}

async function withEnvAsync(
  env: Record<string, string | undefined>,
  run: () => Promise<void>,
): Promise<void> {
  const saved = { ...process.env };
  Object.assign(process.env, env);
  try {
    await run();
  } finally {
    process.env = saved;
  }
}

afterEach(() => {
  delete process.env.VIBERANK_EMPLOYER_TOKEN;
  delete process.env.VIBERANK_SESSION_SECRET;
});

describe("employer guard", () => {
  it("rejects a request with no credentials", () => {
    withEnv({ VIBERANK_EMPLOYER_TOKEN: EMPLOYER }, () => {
      expect(() => requireEmployer(req())).toThrow(ForbiddenError);
      expect(() => requireEmployer(req("wrong-but-same-length!!"))).toThrow(ForbiddenError);
      expect(isEmployer(req(EMPLOYER))).toBe(true);
    });
  });

  it("refuses to serve an unauthenticated API in production", () => {
    withEnv({ NODE_ENV: "production", VIBERANK_EMPLOYER_TOKEN: undefined }, () => {
      // Fail closed: a missing secret is a 500, never an open endpoint.
      expect(() => requireEmployer(req())).toThrow(/refusing to serve/);
    });
  });

  it("refuses a secret too short to be worth anything", () => {
    withEnv({ NODE_ENV: "production", VIBERANK_EMPLOYER_TOKEN: "short" }, () => {
      expect(() => requireEmployer(req("short"))).toThrow(/unset or too short/);
    });
  });
});

describe("candidate session guard", () => {
  it("scopes a token to its own session", () => {
    withEnv({ VIBERANK_SESSION_SECRET: SESSION }, () => {
      const mine = mintSessionToken("session-a")!;
      expect(() => requireSessionAccess(req(mine), "session-a")).not.toThrow();
      // The whole point: holding one candidate link must not read another session.
      expect(() => requireSessionAccess(req(mine), "session-b")).toThrow(ForbiddenError);
      expect(() => requireSessionAccess(req(), "session-a")).toThrow(ForbiddenError);
    });
  });

  it("lets the employer token act on any session", () => {
    withEnv(
      { VIBERANK_SESSION_SECRET: SESSION, VIBERANK_EMPLOYER_TOKEN: EMPLOYER },
      () => {
        expect(() => requireSessionAccess(req(EMPLOYER), "session-a")).not.toThrow();
      },
    );
  });

  it("derives a distinct token per session and rotates with the secret", () => {
    withEnv({ VIBERANK_SESSION_SECRET: SESSION }, () => {
      expect(mintSessionToken("a")).not.toEqual(mintSessionToken("b"));
    });
    withEnv({ VIBERANK_SESSION_SECRET: SESSION }, () => {
      const before = mintSessionToken("a");
      withEnv({ VIBERANK_SESSION_SECRET: `${SESSION}-rotated` }, () => {
        expect(mintSessionToken("a")).not.toEqual(before);
      });
    });
  });
});

describe("guard ordering", () => {
  it("authorises before validating the rest of the body", async () => {
    // An unauthenticated caller with a malformed payload must get 403, not a 422 that
    // echoes the whole schema back: the validator must not be reachable pre-auth.
    const { parseJsonBodyForSession } = await import("@/server/http");
    const schema = z.object({
      sessionId: z.string().min(1),
      message: z.string().min(1).max(10),
    });
    const request = new Request("https://viberank.test/api/judge", {
      method: "POST",
      body: JSON.stringify({ sessionId: "session-a", message: "" }),
      headers: { "content-type": "application/json" },
    });

    await withEnvAsync({ VIBERANK_SESSION_SECRET: SESSION }, async () => {
      await expect(
        parseJsonBodyForSession(request, schema, requireSessionAccess),
      ).rejects.toMatchObject({ status: 403 });
    });
  });
});
