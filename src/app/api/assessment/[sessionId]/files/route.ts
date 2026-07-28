import { z } from "zod";
import { jsonOk, parseJsonBody, parseSearchParams, route } from "@/server/http";
import { requireSessionAccess } from "@/server/auth";
import {
  listWorkspace,
  readWorkspaceFile,
  writeWorkspaceFile,
} from "@/server/assessment/workspace";

export const runtime = "nodejs";

type Context = { params: Promise<{ sessionId: string }> };

/** `?path=` reads one file; without it, lists the checkout. */
export const GET = route(async (request: Request, context: Context) => {
  const { sessionId } = await context.params;
  requireSessionAccess(request, sessionId);
  const { path } = parseSearchParams(request, z.object({ path: z.string().optional() }));
  return jsonOk(
    path
      ? await readWorkspaceFile(sessionId, path)
      : { files: await listWorkspace(sessionId) },
  );
});

const writeSchema = z.object({
  path: z.string().min(1).max(400),
  content: z.string(),
});

export const PUT = route(async (request: Request, context: Context) => {
  const { sessionId } = await context.params;
  requireSessionAccess(request, sessionId);
  const { path, content } = await parseJsonBody(request, writeSchema);
  return jsonOk(await writeWorkspaceFile(sessionId, path, content));
});
