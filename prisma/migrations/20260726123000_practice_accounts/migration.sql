-- Self-serve practice area: accounts and graded attempts.
CREATE TYPE "PracticeAttemptStatus" AS ENUM ('PASSED', 'FAILED', 'ERROR');

CREATE TABLE "PracticeAccount" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "handle" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PracticeAccount_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PracticeAccount_userId_key" ON "PracticeAccount"("userId");
CREATE UNIQUE INDEX "PracticeAccount_handle_key" ON "PracticeAccount"("handle");
ALTER TABLE "PracticeAccount" ADD CONSTRAINT "PracticeAccount_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PracticeAttempt" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "problemId" TEXT NOT NULL,
  "language" TEXT NOT NULL DEFAULT 'python',
  "code" TEXT NOT NULL,
  "status" "PracticeAttemptStatus" NOT NULL,
  "passed" INTEGER NOT NULL DEFAULT 0,
  "failed" INTEGER NOT NULL DEFAULT 0,
  "output" TEXT NOT NULL,
  "durationMs" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PracticeAttempt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PracticeAttempt_accountId_createdAt_idx" ON "PracticeAttempt"("accountId", "createdAt");
CREATE INDEX "PracticeAttempt_problemId_status_idx" ON "PracticeAttempt"("problemId", "status");
ALTER TABLE "PracticeAttempt" ADD CONSTRAINT "PracticeAttempt_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "PracticeAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PracticeAttempt" ADD CONSTRAINT "PracticeAttempt_problemId_fkey"
  FOREIGN KEY ("problemId") REFERENCES "JudgeProblem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
