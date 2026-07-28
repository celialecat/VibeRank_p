/** Error carrying the HTTP status and machine-readable code an API route returns. */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(
    code: string,
    message: string,
    status = 400,
    details?: unknown,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string, id: string) {
    super("not_found", `${resource} ${id} does not exist`, 404);
    this.name = "NotFoundError";
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Not allowed on this resource") {
    super("forbidden", message, 403);
    this.name = "ForbiddenError";
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super("conflict", message, 409);
    this.name = "ConflictError";
  }
}

/** Sandbox provisioning / exec failure (container crash, OOM, exec timeout). */
export class SandboxError extends AppError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("sandbox_failure", message, 502, undefined, options);
    this.name = "SandboxError";
  }
}

/** Model gateway failure: missing credentials, timeout, provider outage. */
export class LlmError extends AppError {
  constructor(
    message: string,
    status = 502,
    options?: { cause?: unknown; code?: string },
  ) {
    super(options?.code ?? "llm_failure", message, status, undefined, options);
    this.name = "LlmError";
  }
}

export class TimeoutError extends AppError {
  constructor(what: string, ms: number, options?: { cause?: unknown }) {
    super("timeout", `${what} timed out after ${ms}ms`, 504, undefined, options);
    this.name = "TimeoutError";
  }
}
