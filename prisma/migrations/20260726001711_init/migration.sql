-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CANDIDATE', 'EMPLOYER', 'ADMIN');

-- CreateEnum
CREATE TYPE "RepositoryMode" AS ENUM ('OPEN_SOURCE', 'ENTERPRISE_RAW', 'PLATFORM_CURATED', 'ENTERPRISE_ADHOC_SANITIZED');

-- CreateEnum
CREATE TYPE "AssessmentKind" AS ENUM ('VIBE_CODING', 'AI_JUDGE');

-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('CREATED', 'PROVISIONING', 'RUNNING', 'SUBMITTED', 'SCORED', 'FAILED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "SandboxProvider" AS ENUM ('E2B', 'DOCKER');

-- CreateEnum
CREATE TYPE "TelemetryEventType" AS ENUM ('AGENT_PROMPT', 'AGENT_COMPLETION', 'CONTEXT_ATTACHMENT', 'DIFF_REVIEW_START', 'DIFF_REVIEW_END', 'DIFF_ACCEPTED', 'DIFF_REJECTED', 'HALLUCINATION_FLAGGED', 'TEST_AUTHORED', 'TEST_RUN', 'SECURITY_INCIDENT', 'TOOL_INVOCATION', 'SESSION_SUBMITTED');

-- CreateEnum
CREATE TYPE "SanitizationStatus" AS ENUM ('PENDING', 'RUNNING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "JudgeRole" AS ENUM ('JUDGE', 'CANDIDATE', 'SYSTEM');

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'CANDIDATE',
    "organizationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployerConfig" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "agentModel" TEXT NOT NULL DEFAULT 'gpt-4o',
    "judgeModel" TEXT NOT NULL DEFAULT 'gpt-4o',
    "judgeSeverity" INTEGER NOT NULL DEFAULT 60,
    "hintBudget" INTEGER NOT NULL DEFAULT 3,
    "allowTerminal" BOOLEAN NOT NULL DEFAULT true,
    "allowBrowser" BOOLEAN NOT NULL DEFAULT false,
    "allowLinter" BOOLEAN NOT NULL DEFAULT true,
    "allowInternet" BOOLEAN NOT NULL DEFAULT false,
    "tokenBudget" INTEGER NOT NULL DEFAULT 180000,
    "timeLimitMin" INTEGER NOT NULL DEFAULT 90,
    "plantHallucinations" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployerConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RepositoryConfig" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "authorId" TEXT,
    "mode" "RepositoryMode" NOT NULL,
    "label" TEXT NOT NULL,
    "gitUrl" TEXT,
    "gitRef" TEXT,
    "commitSha" TEXT,
    "curatedSlug" TEXT,
    "tokenSecretRef" TEXT,
    "setupCommand" TEXT,
    "testCommand" TEXT,
    "hiddenTests" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RepositoryConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SanitizedSnapshot" (
    "id" TEXT NOT NULL,
    "repositoryConfigId" TEXT NOT NULL,
    "status" "SanitizationStatus" NOT NULL DEFAULT 'PENDING',
    "model" TEXT NOT NULL,
    "artifactUrl" TEXT,
    "report" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "SanitizedSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Assessment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "repositoryConfigId" TEXT,
    "kind" "AssessmentKind" NOT NULL,
    "title" TEXT NOT NULL,
    "brief" TEXT NOT NULL,
    "problemId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssessmentSession" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "status" "SessionStatus" NOT NULL DEFAULT 'CREATED',
    "sandboxProvider" "SandboxProvider",
    "sandboxId" TEXT,
    "workdir" TEXT,
    "baselineSha" TEXT,
    "startedAt" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssessmentSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TelemetryEvent" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "type" "TelemetryEventType" NOT NULL,
    "payload" JSONB NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelemetryEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TelemetryLog" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "turnarounds" INTEGER NOT NULL DEFAULT 0,
    "promptTokens" INTEGER NOT NULL DEFAULT 0,
    "completionTokens" INTEGER NOT NULL DEFAULT 0,
    "contextEfficiency" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "contextBytes" INTEGER NOT NULL DEFAULT 0,
    "repoBytes" INTEGER NOT NULL DEFAULT 0,
    "linesAdded" INTEGER NOT NULL DEFAULT 0,
    "linesRemoved" INTEGER NOT NULL DEFAULT 0,
    "filesChanged" INTEGER NOT NULL DEFAULT 0,
    "auditSeconds" INTEGER NOT NULL DEFAULT 0,
    "hallucinationsPlanted" INTEGER NOT NULL DEFAULT 0,
    "hallucinationsCaught" INTEGER NOT NULL DEFAULT 0,
    "testsAuthoredBeforeImpl" INTEGER NOT NULL DEFAULT 0,
    "securityIncidents" INTEGER NOT NULL DEFAULT 0,
    "timeToSolveSeconds" INTEGER NOT NULL DEFAULT 0,
    "hiddenTestsPassed" INTEGER NOT NULL DEFAULT 0,
    "hiddenTestsTotal" INTEGER NOT NULL DEFAULT 0,
    "score" INTEGER NOT NULL DEFAULT 0,
    "breakdown" JSONB,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelemetryLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JudgeProblem" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "track" TEXT NOT NULL,
    "difficulty" INTEGER NOT NULL,
    "statement" TEXT NOT NULL,
    "referenceSolution" TEXT NOT NULL,
    "optimalComplexity" TEXT NOT NULL,
    "hints" JSONB NOT NULL,
    "tags" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JudgeProblem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JudgeMessage" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "role" "JudgeRole" NOT NULL,
    "content" TEXT NOT NULL,
    "codeSnapshot" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JudgeMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JudgeReport" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "logicScore" INTEGER NOT NULL,
    "complexityScore" INTEGER NOT NULL,
    "rigorScore" INTEGER NOT NULL,
    "communicationScore" INTEGER NOT NULL,
    "hintsUsed" INTEGER NOT NULL,
    "claimedComplexity" TEXT,
    "verdict" TEXT NOT NULL,
    "strengths" TEXT[],
    "weaknesses" TEXT[],
    "raw" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JudgeReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Organization_slug_key" ON "Organization"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_organizationId_idx" ON "User"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "EmployerConfig_organizationId_key" ON "EmployerConfig"("organizationId");

-- CreateIndex
CREATE INDEX "RepositoryConfig_organizationId_mode_idx" ON "RepositoryConfig"("organizationId", "mode");

-- CreateIndex
CREATE INDEX "SanitizedSnapshot_repositoryConfigId_status_idx" ON "SanitizedSnapshot"("repositoryConfigId", "status");

-- CreateIndex
CREATE INDEX "Assessment_organizationId_kind_idx" ON "Assessment"("organizationId", "kind");

-- CreateIndex
CREATE INDEX "AssessmentSession_assessmentId_status_idx" ON "AssessmentSession"("assessmentId", "status");

-- CreateIndex
CREATE INDEX "AssessmentSession_candidateId_idx" ON "AssessmentSession"("candidateId");

-- CreateIndex
CREATE INDEX "TelemetryEvent_sessionId_type_idx" ON "TelemetryEvent"("sessionId", "type");

-- CreateIndex
CREATE INDEX "TelemetryEvent_sessionId_occurredAt_idx" ON "TelemetryEvent"("sessionId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "TelemetryLog_sessionId_key" ON "TelemetryLog"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "JudgeProblem_slug_key" ON "JudgeProblem"("slug");

-- CreateIndex
CREATE INDEX "JudgeMessage_sessionId_createdAt_idx" ON "JudgeMessage"("sessionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "JudgeReport_sessionId_key" ON "JudgeReport"("sessionId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployerConfig" ADD CONSTRAINT "EmployerConfig_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepositoryConfig" ADD CONSTRAINT "RepositoryConfig_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepositoryConfig" ADD CONSTRAINT "RepositoryConfig_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SanitizedSnapshot" ADD CONSTRAINT "SanitizedSnapshot_repositoryConfigId_fkey" FOREIGN KEY ("repositoryConfigId") REFERENCES "RepositoryConfig"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_repositoryConfigId_fkey" FOREIGN KEY ("repositoryConfigId") REFERENCES "RepositoryConfig"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "JudgeProblem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentSession" ADD CONSTRAINT "AssessmentSession_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentSession" ADD CONSTRAINT "AssessmentSession_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TelemetryEvent" ADD CONSTRAINT "TelemetryEvent_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AssessmentSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TelemetryLog" ADD CONSTRAINT "TelemetryLog_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AssessmentSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JudgeMessage" ADD CONSTRAINT "JudgeMessage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AssessmentSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JudgeReport" ADD CONSTRAINT "JudgeReport_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AssessmentSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
