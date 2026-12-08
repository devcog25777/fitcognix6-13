-- Phase 3: food photo logging. A meal row can be a custom item (no food database id) with its own
-- approximate nutrition per serving, and records where it came from (manual, plan or photo).
ALTER TABLE "MealLog" ALTER COLUMN "foodId" DROP NOT NULL;
ALTER TABLE "MealLog" ADD COLUMN "name" TEXT,
ADD COLUMN "kcal" DOUBLE PRECISION,
ADD COLUMN "protein" DOUBLE PRECISION,
ADD COLUMN "carbs" DOUBLE PRECISION,
ADD COLUMN "fat" DOUBLE PRECISION,
ADD COLUMN "source" TEXT NOT NULL DEFAULT 'manual',
ADD COLUMN "confidence" DOUBLE PRECISION;
