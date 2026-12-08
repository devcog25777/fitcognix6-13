-- Phase 4: camera form-check session summaries.
CREATE TABLE "FormSession" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "exercise" TEXT NOT NULL,
    "reps" INTEGER NOT NULL DEFAULT 0,
    "goodReps" INTEGER NOT NULL DEFAULT 0,
    "avgTempoS" DOUBLE PRECISION,
    "holdS" INTEGER NOT NULL DEFAULT 0,
    "topFault" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FormSession_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FormSession_memberId_date_idx" ON "FormSession"("memberId", "date");

ALTER TABLE "FormSession" ADD CONSTRAINT "FormSession_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "MemberProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
