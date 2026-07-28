import { z } from "zod";
import { jsonOk, parseJsonBody, route } from "@/server/http";
import { ForbiddenError } from "@/server/errors";
import {
  mintPracticeToken,
  practiceCookieHeader,
  requirePracticeAccount,
} from "@/server/practice/auth";
import { accountProfile, authenticate, registerAccount } from "@/server/practice/service";

export const runtime = "nodejs";

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("register"),
    email: z.email(),
    handle: z
      .string()
      .min(3)
      .max(24)
      .regex(/^[a-z0-9_-]+$/, "handle may only contain a-z, 0-9, _ and -"),
    // Long minimum rather than composition rules: length is what resists guessing.
    password: z.string().min(12).max(200),
    name: z.string().min(1).max(120).optional(),
  }),
  z.object({
    action: z.literal("login"),
    email: z.email(),
    password: z.string().min(1).max(200),
  }),
  z.object({ action: z.literal("logout") }),
]);

/** Register / login / logout for the practice area. */
export const POST = route(async (request) => {
  const body = await parseJsonBody(request, bodySchema);

  if (body.action === "logout") {
    const response = jsonOk({ signedOut: true });
    response.headers.set("set-cookie", practiceCookieHeader(null));
    return response;
  }

  const account =
    body.action === "register"
      ? await registerAccount(body)
      : await authenticate(body);
  if (!account) {
    // Same message whether the email is unknown or the password is wrong.
    throw new ForbiddenError("Invalid email or password");
  }

  const response = jsonOk(
    { handle: account.handle },
    body.action === "register" ? 201 : 200,
  );
  response.headers.set("set-cookie", practiceCookieHeader(mintPracticeToken(account.id)));
  return response;
});

/** Current practice profile: solved counts and recent attempts. */
export const GET = route(async (request) => {
  return jsonOk(await accountProfile(requirePracticeAccount(request)));
});
