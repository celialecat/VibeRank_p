import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError, ForbiddenError } from "@/server/errors";

/**
 * Transport-level authorisation for the API routes.
 *
 * Two principals, because they have opposite privileges:
 *
 * - **Employer** — bearer `VIBERANK_EMPLOYER_TOKEN`. Creates assessments, reads the
 *   hidden judge report and the derived telemetry. Anything a candidate must never see.
 * - **Candidate** — bearer session token, an HMAC of the session id under
 *   `VIBERANK_SESSION_SECRET`, minted when the session is created and handed to that one
 *   candidate. It grants access to *that session only*: no enumeration, no cross-reads.
 *
 * The session token is derived rather than stored, so it needs no schema change and no
 * extra round-trip, and revoking a whole generation of links is a secret rotation.
 *
 * This is a deliberately small stopgap, not an identity system: there are no user
 * accounts, no SSO, no refresh, and the employer token is shared across an organisation.
 * It exists so the platform can be exposed publicly without leaking employer-only
 * scoring; replace it with real auth (NextAuth/Clerk/WorkOS + per-org RBAC) before
 * onboarding a second customer.
 */

const EMPLOYER_TOKEN = "VIBERANK_EMPLOYER_TOKEN";
const SESSION_SECRET = "VIBERANK_SESSION_SECRET";

/**
 * Fail **closed**: a missing secret is a 500, never an open door. In development the
 * routes stay usable without configuration, which is the only place that is acceptable.
 */
function secret(name: string): string | null {
  const value = process.env[name];
  if (value && value.length >= 16) return value;
  if (process.env.NODE_ENV === "production") {
    throw new AppError(
      "auth_misconfigured",
      `${name} is unset or too short; refusing to serve an unauthenticated API`,
      500,
    );
  }
  return null;
}

function bearer(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token.length > 0 ? token : null;
}

/** Constant-time comparison that does not leak length through an early return. */
function equals(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) {
    timingSafeEqual(left, left);
    return false;
  }
  return timingSafeEqual(left, right);
}

/** Token handed to exactly one candidate, scoped to exactly one session. */
export function mintSessionToken(sessionId: string): string | null {
  const key = secret(SESSION_SECRET);
  if (!key) return null;
  return createHmac("sha256", key).update(`session:${sessionId}`).digest("base64url");
}

/** True only when the token is configured *and* presented — never "open by default". */
export function isEmployer(request: Request): boolean {
  const expected = secret(EMPLOYER_TOKEN);
  if (expected === null) return false;
  const presented = bearer(request);
  return presented !== null && equals(presented, expected);
}

/** Guard for employer-only routes: hidden reports, config, assessment creation. */
export function requireEmployer(request: Request): void {
  if (secret(EMPLOYER_TOKEN) === null) return; // dev only: secret() throws in production
  if (!isEmployer(request)) {
    throw new ForbiddenError("Employer credentials required for this endpoint");
  }
}

/**
 * Guard for candidate routes. The employer token is also accepted so support and
 * automated checks can act on a session without minting a candidate link.
 */
export function requireSessionAccess(request: Request, sessionId: string): void {
  const expected = mintSessionToken(sessionId);
  if (expected === null) return; // dev only: secret() throws in production
  const presented = bearer(request);
  if (presented !== null && equals(presented, expected)) return;
  if (isEmployer(request)) return;
  throw new ForbiddenError(`Not authorised for session ${sessionId}`);
}
