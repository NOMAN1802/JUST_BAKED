-- NFR-01/02: daily sheets read the movements dated on or after a day across a whole store.
-- CreateIndex
CREATE INDEX "stock_ledger_storeId_txnDate_idx" ON "stock_ledger"("storeId", "txnDate");

-- CreateIndex
CREATE INDEX "finished_ledger_storeId_txnDate_idx" ON "finished_ledger"("storeId", "txnDate");
