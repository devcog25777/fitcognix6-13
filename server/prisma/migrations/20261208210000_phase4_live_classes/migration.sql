-- Phase 4: live video classes (studio | online | hybrid).
ALTER TABLE "ClassSession" ADD COLUMN "mode" TEXT NOT NULL DEFAULT 'studio';
ALTER TABLE "ClassTemplate" ADD COLUMN "mode" TEXT NOT NULL DEFAULT 'studio';
