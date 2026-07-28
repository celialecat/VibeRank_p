import { z } from "zod";
import { jsonOk, parseJsonBody, route } from "@/server/http";
import { requirePracticeAccount } from "@/server/practice/auth";
import { runPracticeAttempt } from "@/server/practice/service";

export const runtime = "nodejs";
/** Container spin-up plus a pytest run; well above the 60s in-sandbox timeout. */
export const maxDuration = 120;

const bodySchema = z.object({
  slug: z.string().min(1).max(120),
  code: z.string().min(1).max(120_000),
});

/** Grades a practice submission inside an ephemeral sandbox. */
export const POST = route(async (request) => {
  const accountId = requirePracticeAccount(request);
  const body = await parseJsonBody(request, bodySchema);
  return jsonOk(await runPracticeAttempt({ accountId, ...body }));
});
