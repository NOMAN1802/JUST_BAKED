-- CreateTable
CREATE TABLE "recipes" (
    "id" UUID NOT NULL,
    "foodItemId" UUID NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recipes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_versions" (
    "id" UUID NOT NULL,
    "recipeId" UUID NOT NULL,
    "versionNo" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "batchQty" DECIMAL(14,3) NOT NULL,
    "batchUnitId" UUID NOT NULL,
    "expectedOutput" DECIMAL(14,3) NOT NULL,
    "note" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recipe_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_lines" (
    "id" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "lineNo" INTEGER NOT NULL,
    "ingredientType" TEXT NOT NULL,
    "materialId" UUID,
    "foodItemId" UUID,
    "qty" DECIMAL(14,3) NOT NULL,
    "unitId" UUID NOT NULL,
    "baseQty" DECIMAL(14,3) NOT NULL,
    "fromOilBatch" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "recipe_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_extra_costs" (
    "versionId" UUID NOT NULL,
    "extraCostTypeId" UUID NOT NULL,
    "value" DECIMAL(14,4) NOT NULL,

    CONSTRAINT "recipe_extra_costs_pkey" PRIMARY KEY ("versionId","extraCostTypeId")
);

-- CreateTable
CREATE TABLE "productions" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "branchId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "kitchenId" UUID NOT NULL,
    "sectionId" UUID NOT NULL,
    "foodItemId" UUID NOT NULL,
    "recipeVersionId" UUID NOT NULL,
    "batches" DECIMAL(14,3) NOT NULL,
    "plannedOutput" DECIMAL(14,3) NOT NULL,
    "actualOutput" DECIMAL(14,3),
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "costStatus" TEXT,
    "materialCost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "preparedItemCost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "oilCost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "extraCost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalCost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "unitCost" DECIMAL(18,6),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "rejectedById" UUID,
    "rejectedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "reversedById" UUID,
    "reversedAt" TIMESTAMP(3),
    "reversalReason" TEXT,

    CONSTRAINT "productions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_lines" (
    "id" UUID NOT NULL,
    "productionId" UUID NOT NULL,
    "lineNo" INTEGER NOT NULL,
    "recipeLineId" UUID,
    "ingredientType" TEXT NOT NULL,
    "materialId" UUID,
    "foodItemId" UUID,
    "fromOilBatch" BOOLEAN NOT NULL DEFAULT false,
    "plannedQty" DECIMAL(14,3) NOT NULL,
    "actualQty" DECIMAL(14,3) NOT NULL,
    "varianceReason" TEXT,
    "cost" DECIMAL(14,2),

    CONSTRAINT "production_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_lot_uses" (
    "id" UUID NOT NULL,
    "productionLineId" UUID NOT NULL,
    "stockLotId" UUID,
    "finishedLotId" UUID,
    "qty" DECIMAL(14,3) NOT NULL,
    "unitCost" DECIMAL(18,6) NOT NULL,

    CONSTRAINT "production_lot_uses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_extra_costs" (
    "id" UUID NOT NULL,
    "productionId" UUID NOT NULL,
    "extraCostTypeId" UUID NOT NULL,
    "method" TEXT NOT NULL,
    "value" DECIMAL(14,4) NOT NULL,
    "amount" DECIMAL(14,2),

    CONSTRAINT "production_extra_costs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finished_lots" (
    "id" UUID NOT NULL,
    "lotNo" TEXT NOT NULL,
    "foodItemId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "kitchenId" UUID,
    "source" TEXT NOT NULL,
    "productionId" UUID,
    "qtyIn" DECIMAL(14,3) NOT NULL,
    "qtyRemaining" DECIMAL(14,3) NOT NULL,
    "unitCost" DECIMAL(18,6) NOT NULL,
    "producedDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "finished_lots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finished_ledger" (
    "id" BIGSERIAL NOT NULL,
    "foodItemId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "lotId" UUID,
    "txnType" TEXT NOT NULL,
    "txnId" UUID NOT NULL,
    "txnRef" TEXT NOT NULL,
    "txnDate" DATE NOT NULL,
    "qtyChange" DECIMAL(14,3) NOT NULL,
    "unitCost" DECIMAL(18,6) NOT NULL,
    "valueChange" DECIMAL(18,4) NOT NULL,
    "balanceQty" DECIMAL(14,3) NOT NULL,
    "balanceValue" DECIMAL(18,4) NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "finished_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finished_stocks" (
    "foodItemId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "value" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "finished_stocks_pkey" PRIMARY KEY ("foodItemId","storeId")
);

-- CreateIndex
CREATE UNIQUE INDEX "recipes_foodItemId_key" ON "recipes"("foodItemId");

-- CreateIndex
CREATE UNIQUE INDEX "recipe_versions_recipeId_versionNo_key" ON "recipe_versions"("recipeId", "versionNo");

-- CreateIndex
CREATE UNIQUE INDEX "recipe_lines_versionId_lineNo_key" ON "recipe_lines"("versionId", "lineNo");

-- CreateIndex
CREATE UNIQUE INDEX "productions_number_key" ON "productions"("number");

-- CreateIndex
CREATE INDEX "productions_status_idx" ON "productions"("status");

-- CreateIndex
CREATE INDEX "productions_date_idx" ON "productions"("date");

-- CreateIndex
CREATE INDEX "productions_kitchenId_date_idx" ON "productions"("kitchenId", "date");

-- CreateIndex
CREATE INDEX "productions_foodItemId_idx" ON "productions"("foodItemId");

-- CreateIndex
CREATE UNIQUE INDEX "production_lines_productionId_lineNo_key" ON "production_lines"("productionId", "lineNo");

-- CreateIndex
CREATE INDEX "production_lot_uses_productionLineId_idx" ON "production_lot_uses"("productionLineId");

-- CreateIndex
CREATE UNIQUE INDEX "production_extra_costs_productionId_extraCostTypeId_key" ON "production_extra_costs"("productionId", "extraCostTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "finished_lots_lotNo_key" ON "finished_lots"("lotNo");

-- CreateIndex
CREATE INDEX "finished_lots_foodItemId_storeId_producedDate_idx" ON "finished_lots"("foodItemId", "storeId", "producedDate");

-- CreateIndex
CREATE INDEX "finished_ledger_foodItemId_storeId_txnDate_idx" ON "finished_ledger"("foodItemId", "storeId", "txnDate");

-- CreateIndex
CREATE INDEX "finished_ledger_txnId_idx" ON "finished_ledger"("txnId");

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "food_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_versions" ADD CONSTRAINT "recipe_versions_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "recipes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_versions" ADD CONSTRAINT "recipe_versions_batchUnitId_fkey" FOREIGN KEY ("batchUnitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_lines" ADD CONSTRAINT "recipe_lines_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "recipe_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_lines" ADD CONSTRAINT "recipe_lines_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_lines" ADD CONSTRAINT "recipe_lines_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "food_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_lines" ADD CONSTRAINT "recipe_lines_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_extra_costs" ADD CONSTRAINT "recipe_extra_costs_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "recipe_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_extra_costs" ADD CONSTRAINT "recipe_extra_costs_extraCostTypeId_fkey" FOREIGN KEY ("extraCostTypeId") REFERENCES "extra_cost_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productions" ADD CONSTRAINT "productions_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productions" ADD CONSTRAINT "productions_kitchenId_fkey" FOREIGN KEY ("kitchenId") REFERENCES "kitchens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productions" ADD CONSTRAINT "productions_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productions" ADD CONSTRAINT "productions_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "food_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productions" ADD CONSTRAINT "productions_recipeVersionId_fkey" FOREIGN KEY ("recipeVersionId") REFERENCES "recipe_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_lines" ADD CONSTRAINT "production_lines_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "productions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_lines" ADD CONSTRAINT "production_lines_recipeLineId_fkey" FOREIGN KEY ("recipeLineId") REFERENCES "recipe_lines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_lines" ADD CONSTRAINT "production_lines_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_lines" ADD CONSTRAINT "production_lines_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "food_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_lot_uses" ADD CONSTRAINT "production_lot_uses_productionLineId_fkey" FOREIGN KEY ("productionLineId") REFERENCES "production_lines"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_lot_uses" ADD CONSTRAINT "production_lot_uses_stockLotId_fkey" FOREIGN KEY ("stockLotId") REFERENCES "stock_lots"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_lot_uses" ADD CONSTRAINT "production_lot_uses_finishedLotId_fkey" FOREIGN KEY ("finishedLotId") REFERENCES "finished_lots"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_extra_costs" ADD CONSTRAINT "production_extra_costs_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "productions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_extra_costs" ADD CONSTRAINT "production_extra_costs_extraCostTypeId_fkey" FOREIGN KEY ("extraCostTypeId") REFERENCES "extra_cost_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finished_lots" ADD CONSTRAINT "finished_lots_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "food_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finished_lots" ADD CONSTRAINT "finished_lots_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finished_lots" ADD CONSTRAINT "finished_lots_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "productions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finished_ledger" ADD CONSTRAINT "finished_ledger_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "food_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finished_ledger" ADD CONSTRAINT "finished_ledger_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "finished_lots"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finished_stocks" ADD CONSTRAINT "finished_stocks_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "food_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finished_stocks" ADD CONSTRAINT "finished_stocks_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- FR-RCP-04: exactly one active version per recipe.
CREATE UNIQUE INDEX "recipe_versions_one_active" ON "recipe_versions" ("recipeId") WHERE "isActive";

-- An ingredient is either a material or a prepared item, never both or neither.
ALTER TABLE "recipe_lines" ADD CONSTRAINT "recipe_lines_one_ingredient" CHECK (
  ("ingredientType" = 'material' AND "materialId" IS NOT NULL AND "foodItemId" IS NULL) OR
  ("ingredientType" = 'item' AND "foodItemId" IS NOT NULL AND "materialId" IS NULL));
ALTER TABLE "production_lines" ADD CONSTRAINT "production_lines_one_ingredient" CHECK (
  ("ingredientType" = 'material' AND "materialId" IS NOT NULL AND "foodItemId" IS NULL) OR
  ("ingredientType" = 'item' AND "foodItemId" IS NOT NULL AND "materialId" IS NULL));

-- A lot use points at exactly one lot (a store lot or a finished lot).
ALTER TABLE "production_lot_uses" ADD CONSTRAINT "production_lot_uses_one_lot" CHECK (
  ("stockLotId" IS NULL) <> ("finishedLotId" IS NULL));

-- BR-12: a finished lot never goes below zero or above what came in.
ALTER TABLE "finished_lots" ADD CONSTRAINT "finished_lots_qty_range" CHECK (
  "qtyRemaining" >= 0 AND "qtyRemaining" <= "qtyIn");
