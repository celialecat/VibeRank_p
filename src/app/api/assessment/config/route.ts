import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError, NotFoundError } from "@/server/errors";
import { MODEL_CATALOG, isKnownModel } from "@/server/llm/gateway";
import { jsonOk, parseJsonBody, parseSearchParams, route } from "@/server/http";
import { requireEmployer } from "@/server/auth";
import { toEffectivePolicy } from "@/server/assessment/service";

export const runtime = "nodejs";

const querySchema = z.object({ organizationId: z.string().min(1) });

const updateSchema = z.object({
  organizationId: z.string().min(1),
  agentModel: z.string().min(1).optional(),
  judgeModel: z.string().min(1).optional(),
  judgeSeverity: z.number().int().min(0).max(100).optional(),
  hintBudget: z.number().int().min(0).max(10).optional(),
  allowTerminal: z.boolean().optional(),
  allowBrowser: z.boolean().optional(),
  allowLinter: z.boolean().optional(),
  allowInternet: z.boolean().optional(),
  tokenBudget: z.number().int().min(1000).max(2_000_000).optional(),
  timeLimitMin: z.number().int().min(5).max(480).optional(),
  plantHallucinations: z.boolean().optional(),
});

/** Employer configuration the assessment runner and the settings panel both read. */
export const GET = route(async (request) => {
  requireEmployer(request);
  const { organizationId } = parseSearchParams(request, querySchema);
  const config = await prisma.employerConfig.findUnique({ where: { organizationId } });
  if (!config) throw new NotFoundError("EmployerConfig", organizationId);
  return jsonOk({
    policy: toEffectivePolicy(config),
    judgeModel: config.judgeModel,
    plantHallucinations: config.plantHallucinations,
    catalog: Object.entries(MODEL_CATALOG).map(([id, descriptor]) => ({
      id,
      label: descriptor.label,
      provider: descriptor.provider,
    })),
  });
});

export const PUT = route(async (request) => {
  requireEmployer(request);
  const { organizationId, ...patch } = await parseJsonBody(request, updateSchema);
  for (const modelId of [patch.agentModel, patch.judgeModel]) {
    if (modelId && !isKnownModel(modelId)) {
      throw new AppError("unknown_model", `Model ${modelId} is not allowlisted`);
    }
  }
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
  });
  if (!organization) throw new NotFoundError("Organization", organizationId);

  const config = await prisma.employerConfig.upsert({
    where: { organizationId },
    create: { organizationId, ...patch },
    update: patch,
  });
  return jsonOk({ policy: toEffectivePolicy(config), judgeModel: config.judgeModel });
});
