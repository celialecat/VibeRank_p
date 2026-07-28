import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  process.env.VIBERANK_SESSION_SECRET = "unit-test-session-secret-0123456789";
});

const {
  hashPassword,
  verifyPassword,
  mintPracticeToken,
  readPracticeToken,
  practiceCookieHeader,
} = await import("@/server/practice/auth");

describe("practice passwords", () => {
  it("never stores the password and rejects a wrong one", () => {
    const stored = hashPassword("a-long-enough-password");
    expect(stored).not.toContain("a-long-enough-password");
    expect(stored.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("a-long-enough-password", stored)).toBe(true);
    expect(verifyPassword("a-long-enough-passwore", stored)).toBe(false);
  });

  it("salts each hash, so identical passwords do not collide", () => {
    expect(hashPassword("same-password-twice")).not.toBe(hashPassword("same-password-twice"));
  });
});

describe("practice tokens", () => {
  it("round-trips the account id", () => {
    expect(readPracticeToken(mintPracticeToken("account-1"))).toBe("account-1");
  });

  it("refuses a token whose account id was swapped", () => {
    const token = mintPracticeToken("account-1");
    const [, expiresAt, signature] = token.split(".");
    expect(readPracticeToken(`account-2.${expiresAt}.${signature}`)).toBeNull();
  });

  it("refuses an expired token", () => {
    const token = mintPracticeToken("account-1");
    const [accountId, , signature] = token.split(".");
    expect(readPracticeToken(`${accountId}.1.${signature}`)).toBeNull();
  });

  it("refuses malformed input", () => {
    for (const value of ["", "nonsense", "a.b", undefined, null]) {
      expect(readPracticeToken(value)).toBeNull();
    }
  });
});

describe("practice cookie", () => {
  it("is HttpOnly and same-site, and clears itself on logout", () => {
    const set = practiceCookieHeader(mintPracticeToken("account-1"));
    expect(set).toContain("HttpOnly");
    expect(set).toContain("SameSite=Lax");
    expect(practiceCookieHeader(null)).toContain("Max-Age=0");
  });
});
