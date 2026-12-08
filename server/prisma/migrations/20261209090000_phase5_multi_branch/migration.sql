-- Phase 5: multi-branch scale — branch manager role, franchise onboarding, staff contracts,
-- staff attendance, payroll runs and payslips, member transfers, monthly branch facts (analytics warehouse).
-- Generated with `prisma migrate diff` from the Phase 4 schema.

-- CreateEnum
CREATE TYPE "BranchModel" AS ENUM ('COMPANY', 'FRANCHISE');

-- CreateEnum
CREATE TYPE "BranchStatus" AS ENUM ('ONBOARDING', 'LIVE', 'PAUSED');

-- CreateEnum
CREATE TYPE "StaffAttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LEAVE', 'HALF_DAY', 'WEEK_OFF');

-- CreateEnum
CREATE TYPE "PayrollStatus" AS ENUM ('DRAFT', 'APPROVED', 'PAID');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'MANAGER';

-- AlterTable
ALTER TABLE "Branch" ADD COLUMN     "model" "BranchModel" NOT NULL DEFAULT 'COMPANY',
ADD COLUMN     "openedOn" DATE,
ADD COLUMN     "partnerName" TEXT,
ADD COLUMN     "priceFactor" DOUBLE PRECISION NOT NULL DEFAULT 1,
ADD COLUMN     "royaltyPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "status" "BranchStatus" NOT NULL DEFAULT 'LIVE';

-- CreateTable
CREATE TABLE "FranchiseApplication" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "partnerName" TEXT NOT NULL,
    "partnerPhone" TEXT NOT NULL,
    "gstin" TEXT NOT NULL,
    "model" "BranchModel" NOT NULL DEFAULT 'FRANCHISE',
    "royaltyPct" DOUBLE PRECISION NOT NULL DEFAULT 8,
    "steps" JSONB NOT NULL DEFAULT '{}',
    "branchId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "liveAt" TIMESTAMP(3),

    CONSTRAINT "FranchiseApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffContract" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "basicPaise" INTEGER NOT NULL,
    "allowancesPaise" INTEGER NOT NULL DEFAULT 0,
    "ptRatePaise" INTEGER NOT NULL DEFAULT 0,
    "pfEnrolled" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "startsOn" DATE NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffAttendance" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "status" "StaffAttendanceStatus" NOT NULL,
    "checkIn" TIMESTAMP(3),
    "checkOut" TIMESTAMP(3),
    "markedById" TEXT,
    "note" TEXT,

    CONSTRAINT "StaffAttendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollRun" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "status" "PayrollStatus" NOT NULL DEFAULT 'DRAFT',
    "grossPaise" INTEGER NOT NULL DEFAULT 0,
    "netPaise" INTEGER NOT NULL DEFAULT 0,
    "employerPaise" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payslip" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "payableDays" DOUBLE PRECISION NOT NULL,
    "lopDays" DOUBLE PRECISION NOT NULL,
    "ptSessions" INTEGER NOT NULL DEFAULT 0,
    "grossPaise" INTEGER NOT NULL,
    "pfPaise" INTEGER NOT NULL,
    "esiPaise" INTEGER NOT NULL,
    "ptaxPaise" INTEGER NOT NULL,
    "netPaise" INTEGER NOT NULL,
    "employerPaise" INTEGER NOT NULL,

    CONSTRAINT "Payslip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberTransfer" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "membershipId" TEXT,
    "fromBranchId" TEXT NOT NULL,
    "toBranchId" TEXT NOT NULL,
    "status" "TransferStatus" NOT NULL DEFAULT 'REQUESTED',
    "reason" TEXT,
    "daysLeft" INTEGER NOT NULL,
    "daysCarried" INTEGER NOT NULL,
    "keepAllDays" BOOLEAN NOT NULL DEFAULT false,
    "topUpPaise" INTEGER NOT NULL DEFAULT 0,
    "feePaise" INTEGER NOT NULL DEFAULT 0,
    "requestedById" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BranchMonthlyFact" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "collectionsPaise" INTEGER NOT NULL DEFAULT 0,
    "netRevenuePaise" INTEGER NOT NULL DEFAULT 0,
    "expensesPaise" INTEGER NOT NULL DEFAULT 0,
    "payrollPaise" INTEGER NOT NULL DEFAULT 0,
    "royaltyPaise" INTEGER NOT NULL DEFAULT 0,
    "ebitdaPaise" INTEGER NOT NULL DEFAULT 0,
    "members" INTEGER NOT NULL DEFAULT 0,
    "activeMembers" INTEGER NOT NULL DEFAULT 0,
    "newMembers" INTEGER NOT NULL DEFAULT 0,
    "checkins" INTEGER NOT NULL DEFAULT 0,
    "transfersIn" INTEGER NOT NULL DEFAULT 0,
    "transfersOut" INTEGER NOT NULL DEFAULT 0,
    "refreshedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BranchMonthlyFact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FranchiseApplication_code_key" ON "FranchiseApplication"("code");

-- CreateIndex
CREATE UNIQUE INDEX "FranchiseApplication_branchId_key" ON "FranchiseApplication"("branchId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffContract_userId_key" ON "StaffContract"("userId");

-- CreateIndex
CREATE INDEX "StaffContract_branchId_active_idx" ON "StaffContract"("branchId", "active");

-- CreateIndex
CREATE INDEX "StaffAttendance_branchId_date_idx" ON "StaffAttendance"("branchId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "StaffAttendance_userId_date_key" ON "StaffAttendance"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollRun_branchId_month_key" ON "PayrollRun"("branchId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "Payslip_runId_userId_key" ON "Payslip"("runId", "userId");

-- CreateIndex
CREATE INDEX "MemberTransfer_fromBranchId_status_idx" ON "MemberTransfer"("fromBranchId", "status");

-- CreateIndex
CREATE INDEX "MemberTransfer_toBranchId_status_idx" ON "MemberTransfer"("toBranchId", "status");

-- CreateIndex
CREATE INDEX "MemberTransfer_memberId_idx" ON "MemberTransfer"("memberId");

-- CreateIndex
CREATE INDEX "BranchMonthlyFact_month_idx" ON "BranchMonthlyFact"("month");

-- CreateIndex
CREATE UNIQUE INDEX "BranchMonthlyFact_branchId_month_key" ON "BranchMonthlyFact"("branchId", "month");

-- AddForeignKey
ALTER TABLE "FranchiseApplication" ADD CONSTRAINT "FranchiseApplication_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffContract" ADD CONSTRAINT "StaffContract_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffContract" ADD CONSTRAINT "StaffContract_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAttendance" ADD CONSTRAINT "StaffAttendance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAttendance" ADD CONSTRAINT "StaffAttendance_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payslip" ADD CONSTRAINT "Payslip_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PayrollRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payslip" ADD CONSTRAINT "Payslip_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberTransfer" ADD CONSTRAINT "MemberTransfer_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "MemberProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberTransfer" ADD CONSTRAINT "MemberTransfer_fromBranchId_fkey" FOREIGN KEY ("fromBranchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberTransfer" ADD CONSTRAINT "MemberTransfer_toBranchId_fkey" FOREIGN KEY ("toBranchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BranchMonthlyFact" ADD CONSTRAINT "BranchMonthlyFact_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

