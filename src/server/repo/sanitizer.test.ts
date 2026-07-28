import { describe, expect, it } from "vitest";
import { countSecretHits } from "@/server/repo/sanitizer";

describe("countSecretHits", () => {
  it("catches the credential shapes that must never reach a candidate sandbox", () => {
    expect(countSecretHits('const token = "ghp_0123456789abcdefghij";')).toBeGreaterThan(
      0,
    );
    expect(countSecretHits("AKIAIOSFODNN7EXAMPLE")).toBeGreaterThan(0);
    expect(countSecretHits('password: "hunter2hunter2"')).toBeGreaterThan(0);
    expect(
      countSecretHits("-----BEGIN RSA PRIVATE KEY-----\nMIIEow==\n"),
    ).toBeGreaterThan(0);
  });

  it("does not flag sanitized placeholders", () => {
    expect(countSecretHits('const token = "REDACTED_TOKEN";')).toBe(0);
    expect(countSecretHits("export function chargeCustomer() {}")).toBe(0);
  });
});
