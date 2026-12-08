-- Phase 3: wearable sync (Health Connect / Apple Health / file import).
CREATE TABLE "WearableDaily" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "source" TEXT NOT NULL,
    "steps" INTEGER,
    "sleepMinutes" INTEGER,
    "restingHr" INTEGER,
    "activeKcal" INTEGER,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WearableDaily_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WearableDaily_memberId_date_source_key" ON "WearableDaily"("memberId", "date", "source");
CREATE INDEX "WearableDaily_memberId_date_idx" ON "WearableDaily"("memberId", "date");

ALTER TABLE "WearableDaily" ADD CONSTRAINT "WearableDaily_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "MemberProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
