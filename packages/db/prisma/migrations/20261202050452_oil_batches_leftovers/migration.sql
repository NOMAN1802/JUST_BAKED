-- AlterTable
ALTER TABLE "production_lines" ADD COLUMN     "returnedQty" DECIMAL(14,3) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "productions" ADD COLUMN     "oilBatchId" UUID;

-- CreateTable
CREATE TABLE "oil_batches" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "branchId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "kitchenId" UUID NOT NULL,
    "materialId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "splitMethod" TEXT NOT NULL,
    "note" TEXT,
    "carriedFromId" UUID,
    "issuedQty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "issuedCost" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "remainingQty" DECIMAL(14,3),
    "remainingAction" TEXT,
    "discardReason" TEXT,
    "remainingValue" DECIMAL(14,2),
    "netCost" DECIMAL(14,2),
    "closeRequestedById" UUID,
    "closeRequestedAt" TIMESTAMP(3),
    "closedById" UUID,
    "closedAt" TIMESTAMP(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "rejectedById" UUID,
    "rejectedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,

    CONSTRAINT "oil_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oil_batch_issues" (
    "id" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "date" DATE NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "cost" DECIMAL(18,4),
    "note" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),

    CONSTRAINT "oil_batch_issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oil_batch_links" (
    "id" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "productionId" UUID NOT NULL,
    "sharePct" DECIMAL(7,4),
    "allocatedCost" DECIMAL(14,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oil_batch_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leftovers" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "branchId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "kitchenId" UUID NOT NULL,
    "foodItemId" UUID NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "actionId" UUID NOT NULL,
    "effect" TEXT NOT NULL,
    "convertToItemId" UUID,
    "convertQty" DECIMAL(14,3),
    "note" TEXT,
    "status" TEXT NOT NULL,
    "cost" DECIMAL(14,2) NOT NULL,
    "postedAt" TIMESTAMP(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "rejectedById" UUID,
    "rejectedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,

    CONSTRAINT "leftovers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_returns" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "productionId" UUID NOT NULL,
    "productionLineId" UUID NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "note" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_returns_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "oil_batches_number_key" ON "oil_batches"("number");

-- CreateIndex
CREATE UNIQUE INDEX "oil_batches_carriedFromId_key" ON "oil_batches"("carriedFromId");

-- CreateIndex
CREATE INDEX "oil_batches_status_idx" ON "oil_batches"("status");

-- CreateIndex
CREATE INDEX "oil_batches_kitchenId_status_idx" ON "oil_batches"("kitchenId", "status");

-- CreateIndex
CREATE INDEX "oil_batch_issues_batchId_idx" ON "oil_batch_issues"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "oil_batch_links_productionId_key" ON "oil_batch_links"("productionId");

-- CreateIndex
CREATE INDEX "oil_batch_links_batchId_idx" ON "oil_batch_links"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "leftovers_number_key" ON "leftovers"("number");

-- CreateIndex
CREATE INDEX "leftovers_date_idx" ON "leftovers"("date");

-- CreateIndex
CREATE INDEX "leftovers_effect_date_idx" ON "leftovers"("effect", "date");

-- CreateIndex
CREATE INDEX "leftovers_status_idx" ON "leftovers"("status");

-- CreateIndex
CREATE UNIQUE INDEX "material_returns_number_key" ON "material_returns"("number");

-- CreateIndex
CREATE INDEX "material_returns_productionId_idx" ON "material_returns"("productionId");

-- AddForeignKey
ALTER TABLE "productions" ADD CONSTRAINT "productions_oilBatchId_fkey" FOREIGN KEY ("oilBatchId") REFERENCES "oil_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oil_batches" ADD CONSTRAINT "oil_batches_kitchenId_fkey" FOREIGN KEY ("kitchenId") REFERENCES "kitchens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oil_batches" ADD CONSTRAINT "oil_batches_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oil_batches" ADD CONSTRAINT "oil_batches_carriedFromId_fkey" FOREIGN KEY ("carriedFromId") REFERENCES "oil_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oil_batch_issues" ADD CONSTRAINT "oil_batch_issues_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "oil_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oil_batch_links" ADD CONSTRAINT "oil_batch_links_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "oil_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oil_batch_links" ADD CONSTRAINT "oil_batch_links_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "productions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leftovers" ADD CONSTRAINT "leftovers_kitchenId_fkey" FOREIGN KEY ("kitchenId") REFERENCES "kitchens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leftovers" ADD CONSTRAINT "leftovers_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "food_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leftovers" ADD CONSTRAINT "leftovers_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "leftover_actions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leftovers" ADD CONSTRAINT "leftovers_convertToItemId_fkey" FOREIGN KEY ("convertToItemId") REFERENCES "food_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_returns" ADD CONSTRAINT "material_returns_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "productions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_returns" ADD CONSTRAINT "material_returns_productionLineId_fkey" FOREIGN KEY ("productionLineId") REFERENCES "production_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- FR-OIL-06: a staff share is a percentage.
ALTER TABLE "oil_batch_links" ADD CONSTRAINT "oil_batch_links_share_range" CHECK (
  "sharePct" IS NULL OR ("sharePct" >= 0 AND "sharePct" <= 100));
-- Quantities going into a batch and returned materials are never negative.
ALTER TABLE "oil_batch_issues" ADD CONSTRAINT "oil_batch_issues_qty_positive" CHECK ("qty" > 0);
ALTER TABLE "material_returns" ADD CONSTRAINT "material_returns_qty_positive" CHECK ("qty" > 0);
ALTER TABLE "production_lines" ADD CONSTRAINT "production_lines_returned_range" CHECK (
  "returnedQty" >= 0 AND "returnedQty" <= "actualQty");
