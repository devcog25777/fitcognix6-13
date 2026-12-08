-- Phase 3: trainer-approved plan library.
CREATE TABLE "PlanTemplate" (
    "id" TEXT NOT NULL,
    "branchId" TEXT,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "goals" "Goal"[],
    "level" TEXT NOT NULL DEFAULT 'beginner',
    "diet" "Diet",
    "kcal" INTEGER,
    "daysPerWeek" INTEGER,
    "content" TEXT NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "authorId" TEXT,
    "sourcePlanId" TEXT,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlanTemplate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PlanTemplate_branchId_kind_active_idx" ON "PlanTemplate"("branchId", "kind", "active");

ALTER TABLE "PlanTemplate" ADD CONSTRAINT "PlanTemplate_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "TrainerProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
