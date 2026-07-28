import { jsonOk, route } from "@/server/http";
import { requireSessionAccess } from "@/server/auth";
import { submitSession } from "@/server/assessment/service";

export const runtime = "nodejs";
export const maxDuration = 300;

type Context = { params: Promise<{ sessionId: string }> };

export const POST = route(async (request: Request, context: Context) => {
  const { sessionId } = await context.params;
  requireSessionAccess(request, sessionId);
  return jsonOk(await submitSession(sessionId));
});
