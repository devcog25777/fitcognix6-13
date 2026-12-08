-- Phase 3: progress intelligence. Daily readiness check-ins feed the recovery score;
-- AI progress reports reuse AiPlan with kind = 'report' (trainer review stays PENDING until signed off).
CREATE TABLE "ReadinessCheckin" (
    "memberId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "sleepH" DOUBLE PRECISION NOT NULL,
    "soreness" INTEGER NOT NULL,
    "energy" INTEGER NOT NULL,
    "stress" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReadinessCheckin_pkey" PRIMARY KEY ("memberId","date")
);

ALTER TABLE "ReadinessCheckin" ADD CONSTRAINT "ReadinessCheckin_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "MemberProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
