import { describe, expect, it } from "vitest";
import { parsePytest } from "@/server/practice/service";

describe("parsePytest", () => {
  it("reads the final tally, not an intermediate line", () => {
    expect(parsePytest("2 failed, 3 passed in 0.2s\n1 failed, 4 passed in 0.4s")).toEqual({
      passed: 4,
      failed: 1,
      errors: 0,
    });
  });

  it("separates collection errors from assertion failures", () => {
    expect(parsePytest("1 warning, 1 error in 0.5s")).toEqual({
      passed: 0,
      failed: 0,
      errors: 1,
    });
  });

  it("returns zeroes when pytest printed no summary at all", () => {
    expect(parsePytest("Killed")).toEqual({ passed: 0, failed: 0, errors: 0 });
  });
});
