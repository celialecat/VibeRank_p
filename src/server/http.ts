import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/server/errors";

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json({ data }, { status });
}

export function jsonError(
  code: string,
  message: string,
  status: number,
  details?: unknown,
): NextResponse {
  return NextResponse.json({ error: { code, message, details } }, { status });
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch (cause) {
    throw new AppError("invalid_json", "Request body is not valid JSON", 400, undefined, {
      cause,
    });
  }
}

/** Parses and validates a JSON body, turning malformed input into a 400. */
export async function parseJsonBody<S extends z.ZodType>(
  request: Request,
  schema: S,
): Promise<z.output<S>> {
  const raw = await readJson(request);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError("invalid_body", "Request body failed validation", 422, {
      issues: parsed.error.issues,
    });
  }
  return parsed.data;
}

/**
 * Same, but authorises on the session id *before* validating the rest of the body.
 *
 * Ordering matters: validating first means an unauthenticated caller with a malformed
 * payload gets a 422 echoing the whole schema back, so the parser and the API shape are
 * reachable without credentials. Only the one field needed to authorise is read first.
 */
export async function parseJsonBodyForSession<S extends z.ZodType>(
  request: Request,
  schema: S,
  authorize: (request: Request, sessionId: string) => void,
): Promise<z.output<S>> {
  const raw = await readJson(request);
  const sessionId = sessionIdSchema.safeParse(raw);
  if (!sessionId.success) {
    throw new AppError("invalid_body", "sessionId is required", 422);
  }
  authorize(request, sessionId.data.sessionId);

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError("invalid_body", "Request body failed validation", 422, {
      issues: parsed.error.issues,
    });
  }
  return parsed.data;
}

const sessionIdSchema = z.object({ sessionId: z.string().min(1) });

export function parseSearchParams<S extends z.ZodType>(
  request: Request,
  schema: S,
): z.output<S> {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = schema.safeParse(params);
  if (!parsed.success) {
    throw new AppError("invalid_query", "Query string failed validation", 422, {
      issues: parsed.error.issues,
    });
  }
  return parsed.data;
}

/**
 * Turns any thrown value into a typed JSON envelope: `AppError` keeps its status
 * and code, anything else becomes a 500 with the details kept server-side.
 */
export function toErrorResponse(error: unknown): NextResponse {
  if (error instanceof AppError) {
    if (error.status >= 500) console.error(`[${error.code}]`, error);
    return jsonError(error.code, error.message, error.status, error.details);
  }
  console.error("[unhandled_route_error]", error);
  return jsonError("internal_error", "Unexpected server error", 500);
}

/** Wraps a JSON route handler so no failure escapes as an unhandled rejection. */
export function route<Args extends unknown[]>(
  handler: (request: Request, ...args: Args) => Promise<NextResponse>,
) {
  return async (request: Request, ...args: Args): Promise<NextResponse> => {
    try {
      return await handler(request, ...args);
    } catch (error) {
      return toErrorResponse(error);
    }
  };
}
