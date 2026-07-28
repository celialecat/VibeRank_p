import {
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { AppError, ForbiddenError } from "@/server/errors";

/**
 * Authentication for the self-serve practice area.
 *
 * Kept separate from `@/server/auth` on purpose: that module authorises the B2B
 * assessment flow (shared employer bearer token, per-session candidate token), while
 * this one identifies a *person* who signed up to train. A practice cookie must never
 * grant assessment or employer privileges, and vice versa.
 *
 * Passwords are hashed with scrypt (node built-in, memory-hard) and a per-account salt.
 * The cookie is a signed, expiring token rather than a stored session row, which keeps
 * the MVP dependency-free; swap it for a real session store before scaling out.
 */
const SESSION_SECRET = "VIBERANK_SESSION_SECRET";
export const PRACTICE_COOKIE = "viberank_practice";
const TOKEN_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const SCRYPT_KEYLEN = 64;

function secret(): string {
  const value = process.env[SESSION_SECRET];
  if (value && value.length >= 16) return value;
  // Fail closed everywhere: unlike the assessment routes, there is no useful
  // "unauthenticated practice account" to fall back to, even in development.
  throw new AppError(
    "auth_misconfigured",
    `${SESSION_SECRET} is unset or too short; practice accounts are disabled`,
    500,
  );
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, SCRYPT_KEYLEN);
  return `scrypt$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, expected] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !expected) return false;
  const derived = scryptSync(password, Buffer.from(salt, "base64url"), SCRYPT_KEYLEN);
  const expectedBuffer = Buffer.from(expected, "base64url");
  if (expectedBuffer.length !== derived.length) return false;
  return timingSafeEqual(derived, expectedBuffer);
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function mintPracticeToken(accountId: string): string {
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  const payload = `practice:${accountId}:${expiresAt}`;
  return `${accountId}.${expiresAt}.${sign(payload)}`;
}

/** Returns the account id, or null for a missing, tampered or expired token. */
export function readPracticeToken(token: string | undefined | null): string | null {
  if (!token) return null;
  const [accountId, expiresAt, signature] = token.split(".");
  if (!accountId || !expiresAt || !signature) return null;
  const expected = sign(`practice:${accountId}:${expiresAt}`);
  const presented = Buffer.from(signature, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");
  if (presented.length !== expectedBuffer.length) return null;
  if (!timingSafeEqual(presented, expectedBuffer)) return null;
  if (Number(expiresAt) <= Date.now()) return null;
  return accountId;
}

function cookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function currentPracticeAccountId(request: Request): string | null {
  return readPracticeToken(cookie(request, PRACTICE_COOKIE));
}

export function requirePracticeAccount(request: Request): string {
  const accountId = currentPracticeAccountId(request);
  if (!accountId) throw new ForbiddenError("Sign in to your practice account first");
  return accountId;
}

export function practiceCookieHeader(token: string | null): string {
  const flags = [
    `${PRACTICE_COOKIE}=${token ?? ""}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    token ? `Max-Age=${Math.floor(TOKEN_TTL_MS / 1000)}` : "Max-Age=0",
  ];
  // Secure would make the cookie unusable over plain-HTTP local development.
  if (process.env.NODE_ENV === "production") flags.push("Secure");
  return flags.join("; ");
}
