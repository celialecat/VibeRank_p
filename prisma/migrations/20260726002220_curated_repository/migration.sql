-- CreateTable
CREATE TABLE "CuratedRepository" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "track" TEXT NOT NULL,
    "brief" TEXT NOT NULL,
    "files" JSONB NOT NULL,
    "plantedFlaws" JSONB NOT NULL,
    "hiddenTests" JSONB,
    "setupCommand" TEXT,
    "testCommand" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CuratedRepository_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CuratedRepository_slug_key" ON "CuratedRepository"("slug");
