-- CreateTable
CREATE TABLE "sales_import_runs" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "fileName" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "createdById" UUID,
    "linesRead" INTEGER NOT NULL DEFAULT 0,
    "imported" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "pendingMapping" INTEGER NOT NULL DEFAULT 0,
    "shortages" INTEGER NOT NULL DEFAULT 0,
    "errorRows" JSONB,
    "message" TEXT,
    "syncedUntil" TIMESTAMP(3),

    CONSTRAINT "sales_import_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_lines" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "dedupKey" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "externalSaleId" TEXT,
    "lineNo" INTEGER,
    "receiptNo" TEXT,
    "saleDate" DATE NOT NULL,
    "saleTime" TEXT,
    "branchId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "kitchenId" UUID,
    "outlet" TEXT,
    "itemCode" TEXT,
    "itemName" TEXT,
    "mappingKey" TEXT NOT NULL,
    "foodItemId" UUID,
    "qty" DECIMAL(14,3) NOT NULL,
    "unitPrice" DECIMAL(14,2),
    "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "netAmount" DECIMAL(14,2) NOT NULL,
    "status" TEXT NOT NULL,
    "cogs" DECIMAL(14,2),
    "shortageQty" DECIMAL(14,3),
    "postedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_mappings" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "externalCode" TEXT,
    "externalName" TEXT,
    "foodItemId" UUID NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "column_mappings" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "columnMap" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "column_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sales_import_runs_number_key" ON "sales_import_runs"("number");

-- CreateIndex
CREATE INDEX "sales_import_runs_startedAt_idx" ON "sales_import_runs"("startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "sales_lines_dedupKey_key" ON "sales_lines"("dedupKey");

-- CreateIndex
CREATE INDEX "sales_lines_saleDate_idx" ON "sales_lines"("saleDate");

-- CreateIndex
CREATE INDEX "sales_lines_status_mappingKey_idx" ON "sales_lines"("status", "mappingKey");

-- CreateIndex
CREATE INDEX "sales_lines_foodItemId_saleDate_idx" ON "sales_lines"("foodItemId", "saleDate");

-- CreateIndex
CREATE UNIQUE INDEX "item_mappings_key_key" ON "item_mappings"("key");

-- CreateIndex
CREATE UNIQUE INDEX "column_mappings_name_key" ON "column_mappings"("name");

-- AddForeignKey
ALTER TABLE "sales_lines" ADD CONSTRAINT "sales_lines_runId_fkey" FOREIGN KEY ("runId") REFERENCES "sales_import_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_lines" ADD CONSTRAINT "sales_lines_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "food_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_mappings" ADD CONSTRAINT "item_mappings_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "food_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
