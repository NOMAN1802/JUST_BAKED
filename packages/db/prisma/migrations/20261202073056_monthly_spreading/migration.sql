-- AlterTable
ALTER TABLE "production_extra_costs" ADD COLUMN     "spreadId" UUID;

-- AlterTable
ALTER TABLE "productions" ADD COLUMN     "estimatedCost" DECIMAL(14,2);

-- CreateTable
CREATE TABLE "monthly_spreads" (
    "id" UUID NOT NULL,
    "month" TEXT NOT NULL,
    "extraCostTypeId" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "basisTotal" DECIMAL(14,2) NOT NULL,
    "productionCount" INTEGER NOT NULL,
    "unallocated" DECIMAL(14,2) NOT NULL,
    "runById" UUID,
    "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "monthly_spreads_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "monthly_spreads_month_extraCostTypeId_key" ON "monthly_spreads"("month", "extraCostTypeId");

-- AddForeignKey
ALTER TABLE "production_extra_costs" ADD CONSTRAINT "production_extra_costs_spreadId_fkey" FOREIGN KEY ("spreadId") REFERENCES "monthly_spreads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_spreads" ADD CONSTRAINT "monthly_spreads_extraCostTypeId_fkey" FOREIGN KEY ("extraCostTypeId") REFERENCES "extra_cost_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
