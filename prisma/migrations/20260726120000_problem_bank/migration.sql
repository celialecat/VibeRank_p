-- Unified problem bank: classify every problem by origin and difficulty.
CREATE TYPE "ProblemOrigin" AS ENUM ('MANUAL', 'GITHUB_PR', 'MUTATION_SABOTAGE', 'OPEN_DATASET', 'SYNTHETIC_EVOL', 'RESEARCH_PAPER');
CREATE TYPE "ProblemTrack" AS ENUM ('ALGORITHMS', 'MATHEMATICS', 'BRAIN_TEASER', 'REPO_REPAIR');
CREATE TYPE "ProblemDifficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD');

ALTER TABLE "CuratedRepository"
  ADD COLUMN "origin" "ProblemOrigin" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "difficulty" "ProblemDifficulty" NOT NULL DEFAULT 'MEDIUM',
  ADD COLUMN "sourceRef" TEXT,
  ADD COLUMN "license" TEXT,
  ADD COLUMN "ticket" TEXT,
  ADD COLUMN "provenance" JSONB,
  ADD COLUMN "needsReview" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "JudgeProblem"
  ADD COLUMN "origin" "ProblemOrigin" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "difficultyScore" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN "unitTests" TEXT,
  ADD COLUMN "sourceRef" TEXT,
  ADD COLUMN "license" TEXT,
  ADD COLUMN "contaminationRisk" TEXT,
  ADD COLUMN "provenance" JSONB,
  ADD COLUMN "needsReview" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- The legacy 1-10 integer difficulty becomes a bucket plus a 1-5 score inside it.
ALTER TABLE "JudgeProblem" ADD COLUMN "difficultyBucket" "ProblemDifficulty" NOT NULL DEFAULT 'MEDIUM';
UPDATE "JudgeProblem" SET
  "difficultyBucket" = (CASE WHEN "difficulty" <= 3 THEN 'EASY' WHEN "difficulty" >= 7 THEN 'HARD' ELSE 'MEDIUM' END)::"ProblemDifficulty",
  "difficultyScore" = GREATEST(1, LEAST(5, CEIL("difficulty"::numeric / 2)::int));
ALTER TABLE "JudgeProblem" DROP COLUMN "difficulty";
ALTER TABLE "JudgeProblem" RENAME COLUMN "difficultyBucket" TO "difficulty";

-- Free-text track becomes an enum; anything unrecognised falls back to ALGORITHMS.
ALTER TABLE "JudgeProblem" ADD COLUMN "trackEnum" "ProblemTrack" NOT NULL DEFAULT 'ALGORITHMS';
UPDATE "JudgeProblem" SET "trackEnum" = (CASE
  WHEN lower("track") LIKE 'math%' THEN 'MATHEMATICS'
  WHEN lower("track") LIKE '%teaser%' THEN 'BRAIN_TEASER'
  WHEN lower("track") LIKE '%repo%' THEN 'REPO_REPAIR'
  ELSE 'ALGORITHMS' END)::"ProblemTrack";
ALTER TABLE "JudgeProblem" DROP COLUMN "track";
ALTER TABLE "JudgeProblem" RENAME COLUMN "trackEnum" TO "track";

CREATE INDEX "JudgeProblem_track_difficulty_origin_idx" ON "JudgeProblem"("track", "difficulty", "origin");

ALTER TABLE "AssessmentSession" ADD COLUMN "problemId" TEXT;
ALTER TABLE "AssessmentSession"
  ADD CONSTRAINT "AssessmentSession_problemId_fkey"
  FOREIGN KEY ("problemId") REFERENCES "JudgeProblem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
