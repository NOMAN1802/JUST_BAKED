# @jb/domain

Pure functions for every calculation in SRS section 5. There is no database, HTTP or React code here.
Only `@jb/contracts` may be imported.

| Module       | Exports                                                          | Rules                                     |
| ------------ | ---------------------------------------------------------------- | ----------------------------------------- |
| `decimal`    | `dec`, `D`, `roundMoney`, `roundQty`                             | BR-14                                     |
| `allocation` | `allocateByWeights` (rounding difference to the last share)      | BR-06                                     |
| `units`      | `toBaseQty`, `convertQty` (count↔weight needs a material factor) | BR-01, BR-02                              |
| `fifo`       | `consumeFifo`, `sortLotsFifo`, `availableQty`                    | BR-03, BR-09, BR-12, FR-STK-07, FR-SAL-07 |
| `landedCost` | `landedCosts`                                                    | SRS 5.2, FR-PUR-02                        |
| `production` | `plannedIngredients`, `needsVarianceReason`, `productionCost`    | BR-04, FR-PRD-02/03/04, FR-CST-01         |
| `oil`        | `closeOilBatch`, `allocateOilBatch`                              | SRS 5.4, BR-05, BR-06, FR-OIL-03..06      |
| `extraCost`  | `extraCost`, `spreadMonthly`                                     | BR-07, BR-08, FR-CST-03                   |
| `margin`     | `margin`                                                         | BR-10                                     |
| `recipes`    | `findRecipeCycle`, `wouldCreateRecipeCycle`                      | FR-RCP-06                                 |
| `alerts`     | `alertLevel`, `alertTransition`                                  | FR-STK-08, FR-FGS-03                      |
| `sales`      | `saleDedupKey`, `partitionDuplicateSales`                        | FR-SAL-05                                 |
| `errors`     | `DomainError` (with `code` and `details`)                        | –                                         |

## Rules

- All math goes through `decimal.js`. Never use JS floats for money or quantities.
- Functions return **unrounded** `Dec` values. Callers round with `roundMoney` / `roundQty` only when storing (BR-14).
  Allocation helpers are the exception: they return money already rounded so the shares total exactly.
- Business-rule failures throw `DomainError`. The API maps the `code` to a 4xx response.
- `src/acceptance.test.ts` holds the SRS acceptance tests AT-01, 02, 05, 06, 07, 08 and 09 plus the PRD burger example.
  They must stay green.
