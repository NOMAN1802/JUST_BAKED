# Just Baked: user acceptance test (UAT) checklist

This checklist is for the client's team to confirm that Just Baked does what the SRS promises before it goes live. It walks through the twelve key acceptance tests of **SRS section 10.1 (AT-01…AT-12)** on screen, step by step, with the result each step must show. At the end, a sign-off sheet records the outcome.

The same twelve tests already run automatically on every release (`pnpm e2e`). This checklist is the client's own check, by hand, on the UAT server.

---

## How to use this checklist

- **Where:** on the **UAT server**, never on the live system. Start from a **fresh UAT database** that has only the first set-up (`pnpm db:seed`): the Admin account, the built-in roles, settings, Main branch, Main store, Main kitchen, units, sections and the starting categories and reasons.
- **When:** do the whole checklist **on one day**, in the order given. Each test leaves stock that the next one counts on. The figures below assume nothing else happens on the UAT server meanwhile.
- **Who:** one person can do it all, signing in as each user in turn, or one person per role. Use a separate browser window (or a private window) for each user, so you don't have to sign out and in all the time.
- **Ticking:** for each **Expected** line, tick **☐ → ☑** when the screen shows exactly that. If it doesn't, mark the test **Fail**, note what you saw in the **Problem log** (end of this document), and carry on with the next test where you can.
- **Numbers:** money is in taka (৳). Record numbers (PUR-…, PRD-…, OIL-…) depend on the order you work in; where you need one later, the checklist asks you to write it down.
- **Words:** button and field names are written in **bold** exactly as they appear on screen. The [user manual](USER_MANUAL.md) explains each screen in more detail.

**UAT server address:** ____________________________ **Test date:** \_\_\_\_/\_\_\_\_/20\_\_

---

## Part A. Preparation (about 30 minutes)

Part A sets up the users, lists and recipes the tests use. It is not a test itself, but if any step fails, note it in the Problem log.

### A1. Users (Admin)

Sign in as the **Admin**. Go to **Users & roles → Users → New user** and create these three users. Give each one a first password (at least 8 characters, with a letter and a number) and press **Create user**.

| Full name   | Username   | Role          | Kitchen          |
| ----------- | ---------- | ------------- | ---------------- |
| UAT Manager | `manager1` | Manager       | (leave empty)    |
| UAT Store   | `store1`   | Store keeper  | (leave empty)    |
| UAT Cook    | `cook1`    | Kitchen staff | **Main kitchen** |

From here on, "the **Manager**", "the **Store keeper**" and "the **Cook**" mean these users, signed in. "The **Admin**" is the first Admin account.

### A2. Supplier and lists (Admin)

Go to **Setup**.

1. **Suppliers** → **New supplier**: Name **Rahman Traders**. Press **Create supplier**.
2. **Food item categories** → **New category**: Name **Kitchen**. Press **Create category**.
3. **Raw materials** → **New material**, once for each row below. Leave the fields not listed at their defaults. Press **Create material** each time.

   | Code       | Name       | Category  | Base unit | Low-stock limit (base units) | Reusable |
   | ---------- | ---------- | --------- | --------- | ---------------------------- | -------- |
   | `FLOUR`    | Flour      | Dry goods | kg        | 0                            | no       |
   | `SUGAR`    | Sugar      | Dry goods | kg        | 0                            | no       |
   | `BUTTER`   | Butter     | Dairy     | kg        | 0                            | no       |
   | `SEMOLINA` | Semolina   | Dry goods | kg        | **25**                       | no       |
   | `OIL`      | Frying oil | Oil       | kg        | 0                            | **yes**  |

4. **Food items** → **New food item**, once for each row below. Press **Create food item** each time.

   | Code    | Name        | Category | Section    | Unit |
   | ------- | ----------- | -------- | ---------- | ---- |
   | `CAKE`  | Sponge cake | Kitchen  | Bakery     | pc   |
   | `FAST`  | Fast food   | Kitchen  | Restaurant | kg   |
   | `LUNCH` | Lunch       | Kitchen  | Restaurant | kg   |

### A3. Recipes (Manager)

Sign in as the **Manager**. Go to **Recipes → New recipe** and create these three recipes. For each: pick the **Food item**, set **Batch size** to **1** and **Unit** to **kg**, fill in **One batch makes**, then press **Add ingredient** for each ingredient line. Press **Save recipe**.

| Food item   | One batch makes | Ingredients (quantity for one batch)                           |
| ----------- | --------------- | -------------------------------------------------------------- |
| Sponge cake | **40** pc       | Flour **15** kg                                                |
| Fast food   | **1** kg        | Flour **1** kg; Frying oil **0.1** kg, tick **From oil batch** |
| Lunch       | **1** kg        | Flour **1** kg; Frying oil **0.1** kg, tick **From oil batch** |

**Preparation done:** ☐ Signed (tester) ____________

---

## Part B. The acceptance tests

The tests run in this order: AT-12, AT-02, AT-01 with AT-03 and AT-07, AT-04, AT-08, AT-05, AT-06, AT-11, AT-09, AT-10.

### AT-12. Kitchen staff cannot open Reports

**SRS:** Kitchen staff opens Reports → access denied. (SRS 4.12, NFR-05)

| #   | Who   | Step                                                                             | Expected                                                               | ☐   |
| --- | ----- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | --- |
| 1   | Cook  | Sign in. Look at the menu on the left.                                           | There is **no Reports** item.                                          | ☐   |
| 2   | Cook  | In the address bar, type the UAT address followed by `/reports` and press Enter. | The screen shows **No access**: _"Your role cannot open this screen"_. | ☐   |
| 3   | Admin | Sign in. Open **Reports** from the menu.                                         | The Reports screen opens, with the list of reports.                    | ☐   |

**Result:** ☐ Pass ☐ Fail

### AT-02. Transport is shared over the items by value

**SRS:** A purchase with ৳100 transport over two lines worth ৳600 and ৳400 → the transport is split ৳60 and ৳40 into landed costs. (FR-PUR-03, BR-03)

| #   | Who          | Step                                                                                                                                                                                                                                        | Expected                                                                                     | ☐   |
| --- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | --- |
| 1   | Store keeper | **Purchases → New purchase**. **Supplier**: Rahman Traders. Item 1: **Material** BUTTER · Butter, **Quantity** 10 (kg), **Price per unit** 60. **Add item**. Item 2: SUGAR · Sugar, 4 kg at 100. **Add charge**: Transport, amount **100**. | The amounts show ৳600 and ৳400.                                                              | ☐   |
| 2   | Store keeper | Press **Save and send for approval**.                                                                                                                                                                                                       | The purchase opens with a number (PUR-…) and status **Submitted**.                           | ☐   |
| 3   | Manager      | **Approvals**, open the purchase. Press **Approve and add to stock**.                                                                                                                                                                       | _"Approved; stock added"_.                                                                   | ☐   |
| 4   | Manager      | Read the two lines of the approved purchase.                                                                                                                                                                                                | **Butter**: **Charges** **৳60.00**, **Cost per unit** **৳66/kg** (600 + 60 = 660 for 10 kg). | ☐   |
| 5   |              |                                                                                                                                                                                                                                             | **Sugar**: **Charges** **৳40.00**, **Cost per unit** **৳110/kg** (400 + 40 = 440 for 4 kg).  | ☐   |

**Result:** ☐ Pass ☐ Fail

### AT-01, AT-03 and AT-07. FIFO cost, stock moves only on approval, unit cost and yield

**SRS:**

- AT-01: buy 10 kg flour at ৳60 and later 10 kg at ৳70; produce using 15 kg → flour used costs 10 × 60 + 5 × 70 = **৳950**; **5 kg left at ৳70**. (BR-01, FR-STK)
- AT-03: a production sent but not approved → **stock unchanged** until the Manager approves. (FR-PRD-06, BR-12)
- AT-07: the recipe expects 40 pieces and 38 come out → **unit cost = total cost ÷ 38**; **yield 95%** shown. (FR-PRD-08)

| #   | Who          | Step                                                                                                                          | Expected                                                                                                                               | ☐   |
| --- | ------------ | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --- |
| 1   | Store keeper | **Purchases → New purchase**: Rahman Traders, FLOUR · Flour, **10** kg at **60**, no charges. **Save and send for approval**. | Status **Submitted**.                                                                                                                  | ☐   |
| 2   | Manager      | Approve it (**Approve and add to stock**).                                                                                    | _"Approved; stock added"_.                                                                                                             | ☐   |
| 3   | Store keeper | A second purchase: Flour, **10** kg at **70**. **Save and send for approval**.                                                | The purchase shows **One price differs** from the last price (৳70 against ৳60 is more than 10%). This is expected; it can be approved. | ☐   |
| 4   | Manager      | Approve it.                                                                                                                   | _"Approved; stock added"_.                                                                                                             | ☐   |
| 5   | Manager      | **Stock → Live stock**.                                                                                                       | Flour: **20 kg** in stock.                                                                                                             | ☐   |
| 6   | Cook         | **Production → New production**. Tap **Sponge cake**. Leave **Number of batches** at 1. Type **Actual output** **38**.        | Flour 15 kg is filled in from the recipe. Under the output: **Yield 95% of plan**.                                                     | ☐   |
| 7   | Cook         | Press **Send for approval**.                                                                                                  | The production opens with a number (PRD-…) and status **Submitted**.                                                                   | ☐   |
| 8   | Manager      | **AT-03:** **Stock → Live stock**, before approving.                                                                          | Flour is **still 20 kg**.                                                                                                              | ☐   |
| 9   | Manager      | **Approvals**, open the production. Press **Approve**.                                                                        | _"Approved; output added to finished stock"_.                                                                                          | ☐   |
| 10  | Manager      | **AT-01:** read the Flour line of the approved production.                                                                    | Flour cost **৳950.00**, taken from **both** flour price tags (both P-… numbers are listed).                                            | ☐   |
| 11  | Manager      | **AT-07:** read the figures at the top of the production.                                                                     | **Yield 95%**. **Cost per unit ৳25/pc** (৳950 ÷ 38).                                                                                   | ☐   |
| 12  | Manager      | **AT-03 / AT-01:** **Stock → Live stock**. Then click **Flour** to open its price tags.                                       | Flour: **5 kg** in stock. Only one price tag is left, the ৳70 one: **5 / 10 kg** at **৳70/kg**.                                        | ☐   |
| 13  | Manager      | **Finished stock**.                                                                                                           | Sponge cake: **38 pc**.                                                                                                                | ☐   |

**Results:** AT-01 ☐ Pass ☐ Fail AT-03 ☐ Pass ☐ Fail AT-07 ☐ Pass ☐ Fail

### AT-04. Approval is blocked when stock is short

**SRS:** A production needs more of a material than is in stock → approval blocked with a shortage list. (FR-PRD-07, BR-12)

| #   | Who     | Step                                                                                                        | Expected                                                                                         | ☐   |
| --- | ------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | --- |
| 1   | Cook    | **Production → New production**. Tap **Sponge cake**, 1 batch, **Actual output** 40. **Send for approval**. | Status **Submitted**. (The recipe needs 15 kg flour; only 5 kg is left.)                         | ☐   |
| 2   | Manager | Open it from **Approvals**. Press **Approve**.                                                              | **Approval blocked: not enough stock**, listing **Flour: need 15 kg · have 5 kg · short 10 kg**. | ☐   |
| 3   | Manager | **Stock → Live stock**.                                                                                     | Flour is **still 5 kg**. Nothing moved.                                                          | ☐   |
| 4   | Manager | Back on the production, press **Reject** and give the reason "UAT shortage test".                           | Status **Rejected**. (This clears it away so it doesn't wait in Approvals.)                      | ☐   |

**Result:** ☐ Pass ☐ Fail

### AT-08. One low-stock alert, not repeated, resolved by a purchase

**SRS:** A material falls to its low-stock limit → one active alert on the dashboard; none repeated on further use; resolved after a purchase lifts stock above the limit. (FR-STK-08, FR-NTF)

Semolina has a low-stock limit of 25 kg (Part A2).

| #   | Who          | Step                                                                                                                                    | Expected                                                                                                                                 | ☐   |
| --- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --- |
| 1   | Store keeper | **Purchases → New purchase**: Rahman Traders, SEMOLINA · Semolina, **40** kg at **50**. **Save and send for approval**.                 | Status **Submitted**.                                                                                                                    | ☐   |
| 2   | Manager      | Approve it.                                                                                                                             | Semolina 40 kg in stock.                                                                                                                 | ☐   |
| 3   | Store keeper | **Stock → Damage → New damage record**: **Reason** Spoiled; **Material** Semolina, **Quantity** **15**. **Save and send for approval**. | Status **Submitted**.                                                                                                                    | ☐   |
| 4   | Manager      | Open it from **Approvals**. Press **Approve and update stock**.                                                                         | _"Approved; stock updated"_. Semolina is now **25 kg**, exactly at its limit.                                                            | ☐   |
| 5   | Store keeper | Open **Dashboard**.                                                                                                                     | Under the stock warnings, **one** Semolina line: **25 kg left · limit 25 kg**. The bell has **one** low-stock notification for Semolina. | ☐   |
| 6   | Store keeper | A second damage record: Spoiled, Semolina **15** kg. Send it; the **Manager** approves it.                                              | Semolina is now **10 kg**.                                                                                                               | ☐   |
| 7   | Store keeper | Reload the **Dashboard**. Check the bell.                                                                                               | **Still one** Semolina line, now **10 kg left · limit 25 kg**. **No second** low-stock notification for Semolina.                        | ☐   |
| 8   | Store keeper | **Purchases → New purchase**: Semolina **30** kg at **50**. Send it; the **Manager** approves it.                                       | Semolina is now **40 kg**.                                                                                                               | ☐   |
| 9   | Store keeper | Reload the **Dashboard**.                                                                                                               | **No** Semolina line any more: the alert is resolved.                                                                                    | ☐   |

**Result:** ☐ Pass ☐ Fail

### AT-05. Oil batch shared by amount of food made

**SRS:** Open a 10 kg oil batch at ৳200/kg; fast food (5 kg output) and lunch (15 kg output) link to it; close with 2 kg carried forward → **net cost ৳1,600; fast food ৳400, lunch ৳1,200**; the new batch starts with **2 kg at ৳200/kg**. (FR-OIL-01…06, BR-05, BR-06)

| #   | Who          | Step                                                                                                                                                                                                   | Expected                                                                                            | ☐   |
| --- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- | --- |
| 1   | Store keeper | **Purchases → New purchase**: Rahman Traders. Frying oil **20** kg at **200**; **Add item**: Flour **40** kg at **70**. **Save and send for approval**.                                                | Status **Submitted**. (The flour is for frying in AT-05 and AT-06.)                                 | ☐   |
| 2   | Manager      | Approve it.                                                                                                                                                                                            | Frying oil 20 kg and Flour 45 kg in stock.                                                          | ☐   |
| 3   | Cook         | **Oil batches → Open oil batch**. **Which oil?** Frying oil. **Quantity** **10**. **Send for approval**.                                                                                               | Status **Submitted**. **Write down its number:** OIL-\_\_\_\_\_\_                                   | ☐   |
| 4   | Manager      | Open it from **Approvals**. Press **Approve and issue oil**.                                                                                                                                           | The batch is **open**: **Oil issued 10 kg**, **Cost per unit ৳200/kg**. Frying oil in stock: 10 kg. | ☐   |
| 5   | Cook         | **Production → New production**. Tap **Fast food**. **Number of batches** **5**, **Actual output** **5**. Under **Which oil batch did you fry in?** pick the batch from step 3. **Send for approval**. | Status **Submitted**. **Write down its number:** PRD-\_\_\_\_\_\_                                   | ☐   |
| 6   | Cook         | Same for **Lunch**: **15** batches, **Actual output** **15**, the same oil batch. **Send for approval**.                                                                                               | Status **Submitted**. **Write down its number:** PRD-\_\_\_\_\_\_                                   | ☐   |
| 7   | Manager      | Approve both productions.                                                                                                                                                                              | Both approved. Their cost is marked **provisional** (the oil batch is still open).                  | ☐   |
| 8   | Cook         | Open the oil batch from step 3. Press **Close batch**. **Oil left in the pan** **2**. Press **Carry into a new batch**, then **By amount of food made**.                                               | The dialog shows the cost split.                                                                    | ☐   |
| 9   | Cook         | Press **Close and share the cost**.                                                                                                                                                                    | The batch is closed. **Shared out ৳1,600.00** (10 kg × ৳200, less 2 kg × ৳200 carried forward).     | ☐   |
| 10  |              |                                                                                                                                                                                                        | **Fast food ৳400.00** and **Lunch ৳1,200.00** (5 kg and 15 kg of 20 kg made).                       | ☐   |
| 11  | Cook         | Click the batch number after **Carried into**.                                                                                                                                                         | A new open batch: **Oil issued 2 kg**, **Cost per unit ৳200/kg**.                                   | ☐   |
| 12  | Manager      | Open the two productions.                                                                                                                                                                              | Their cost is now **final** and includes the oil share.                                             | ☐   |

**Result:** ☐ Pass ☐ Fail

### AT-06. Oil batch shared by staff estimate

**SRS:** The same batch closed with a staff estimate of 30% / 70% → **fast food ৳480, lunch ৳1,120**. (FR-OIL-05)

A batch can only be closed once, so AT-06 repeats the AT-05 frying on a second 10 kg batch.

| #   | Who     | Step                                                                                                                                                                         | Expected                                                                                                               | ☐   |
| --- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --- |
| 1   | Cook    | **Oil batches → Open oil batch**: Frying oil, **10** kg. **Send for approval**; the **Manager** presses **Approve and issue oil**.                                           | An open batch: **Oil issued 10 kg**, **Cost per unit ৳200/kg**. **Write down its number:** OIL-\_\_\_\_\_\_            | ☐   |
| 2   |         |                                                                                                                                                                              | Frying oil in stock is now **0**, and the Manager's **Dashboard** shows Frying oil **Out of stock**. This is expected. | ☐   |
| 3   | Cook    | New production: **Fast food**, **5** batches, output **5**. Under **Which oil batch did you fry in?** pick **this new batch** (not the 2 kg batch carried from AT-05). Send. | Submitted. PRD-\_\_\_\_\_\_                                                                                            | ☐   |
| 4   | Cook    | New production: **Lunch**, **15** batches, output **15**, the same new batch. Send.                                                                                          | Submitted. PRD-\_\_\_\_\_\_                                                                                            | ☐   |
| 5   | Manager | Approve both productions.                                                                                                                                                    | Both approved, cost provisional. Flour in stock is back to **5 kg**.                                                   | ☐   |
| 6   | Cook    | Open the batch from step 1. **Close batch**. **Oil left in the pan** **2**, **Carry into a new batch**. Press **By staff estimate (%)**.                                     | A share box for each production.                                                                                       | ☐   |
| 7   | Cook    | Type **30** for the Fast food production and **70** for the Lunch production.                                                                                                | **Total 100%**.                                                                                                        | ☐   |
| 8   | Cook    | Press **Close and share the cost**.                                                                                                                                          | **Shared out ৳1,600.00**. **Fast food ৳480.00** (30%) and **Lunch ৳1,120.00** (70%).                                   | ☐   |

**Result:** ☐ Pass ☐ Fail

Two 2 kg batches carried forward are left open. That is fine; leave them.

### AT-11. Leftover marked "Waste"

**SRS:** Leftover marked "Waste" → finished stock reduced; cost shown in the waste report. (FR-LFT-01…03, BR-11)

The Sponge cakes from AT-07 cost ৳25 each, and 38 are in finished stock.

| #   | Who     | Step                                                                                                                                             | Expected                                                                      | ☐   |
| --- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | --- |
| 1   | Cook    | **Leftovers → Record leftover**. Tap **Sponge cake**. **Quantity left** **3**. Under **What happens to it?** press **Waste**. **Save leftover**. | The leftover is saved straight away (৳75 is under the ৳1,000 approval limit). | ☐   |
| 2   | Manager | **Finished stock**.                                                                                                                              | Sponge cake: **35 pc** (38 − 3).                                              | ☐   |
| 3   | Manager | **Reports** → **Leftovers and waste**, today's date.                                                                                             | A Sponge cake line with action **Waste** and cost **৳75.00** (3 × ৳25).       | ☐   |

**Result:** ☐ Pass ☐ Fail

### AT-09. The same sales file imported twice

**SRS:** Same CSV file imported twice → the second import skips all lines as duplicates. (FR-SAL-05)

**Before you start:** open `Doc/uat/at09-sales.csv` in **Notepad** (not Excel, which changes dates). Use **Edit → Replace** to replace every `DD/MM/YYYY` with **today's date**, for example `05/12/2026`. Save it.

| #   | Who     | Step                                                                   | Expected                                                                                                | ☐   |
| --- | ------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --- |
| 1   | Manager | **Sales import → Import runs → Import file**. Choose `at09-sales.csv`. | The preview shows **2** rows as **New** and _"2 lines will be saved."_                                  | ☐   |
| 2   | Manager | Press **Import**.                                                      | The run opens: **Imported 2**.                                                                          | ☐   |
| 3   | Manager | **Finished stock**.                                                    | Sponge cake: **32 pc** (35 − 3 sold).                                                                   | ☐   |
| 4   | Manager | **Import file** again and choose the **same file**.                    | Both rows show **Already imported**. _"0 lines will be saved."_ The **Import** button can't be pressed. | ☐   |
| 5   | Manager | **Finished stock**.                                                    | Sponge cake is **still 32 pc**.                                                                         | ☐   |

**Result:** ☐ Pass ☐ Fail

### AT-10. An unknown item waits for mapping

**SRS:** CSV contains an unknown item code → the line is held in "needs mapping"; imported after mapping. (FR-SAL-04)

**Before you start:** replace `DD/MM/YYYY` with today's date in `Doc/uat/at10-sales.csv`, the same way. Its second line has the item code **SC-99**, which is not a food item code in Just Baked.

| #   | Who     | Step                                                                    | Expected                                                                                    | ☐   |
| --- | ------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | --- |
| 1   | Manager | **Sales import → Import runs → Import file**. Choose `at10-sales.csv`.  | One row **New**, one row **Needs mapping**. _"2 lines will be saved (1 wait for mapping)."_ | ☐   |
| 2   | Manager | Press **Import**.                                                       | The run shows **Imported 1** and **Need mapping 1**.                                        | ☐   |
| 3   | Manager | **Finished stock**.                                                     | Sponge cake: **30 pc** (only the CAKE line has taken stock).                                | ☐   |
| 4   | Manager | **Sales import → Item mapping**.                                        | **SC-99** (Sponge slice) is waiting.                                                        | ☐   |
| 5   | Manager | Under **Map to**, pick **CAKE · Sponge cake** for SC-99. Press **Map**. | _"Mapped; 1 line imported"_. SC-99 leaves the waiting list.                                 | ☐   |
| 6   | Manager | **Finished stock**.                                                     | Sponge cake: **27 pc** (30 − 3).                                                            | ☐   |

**Result:** ☐ Pass ☐ Fail

---

## Part C. Sign-off sheet

### Results

| Test  | What it proves                                    | Pass | Fail | Problem no. | Tester initials |
| ----- | ------------------------------------------------- | :--: | :--: | ----------- | --------------- |
| AT-01 | FIFO cost of material used (৳950, 5 kg at ৳70)    |  ☐   |  ☐   |             |                 |
| AT-02 | Purchase charges shared by value (৳60 / ৳40)      |  ☐   |  ☐   |             |                 |
| AT-03 | Stock moves only when production is approved      |  ☐   |  ☐   |             |                 |
| AT-04 | Approval blocked with a shortage list             |  ☐   |  ☐   |             |                 |
| AT-05 | Oil batch shared by amount made, 2 kg carried     |  ☐   |  ☐   |             |                 |
| AT-06 | Oil batch shared by staff estimate (30% / 70%)    |  ☐   |  ☐   |             |                 |
| AT-07 | Unit cost ÷ actual output; yield 95%              |  ☐   |  ☐   |             |                 |
| AT-08 | One low-stock alert, not repeated, then resolved  |  ☐   |  ☐   |             |                 |
| AT-09 | Same sales file twice: no duplicates              |  ☐   |  ☐   |             |                 |
| AT-10 | Unknown sales item held, imported after mapping   |  ☐   |  ☐   |             |                 |
| AT-11 | Waste leaves finished stock; cost in waste report |  ☐   |  ☐   |             |                 |
| AT-12 | Kitchen staff cannot open Reports                 |  ☐   |  ☐   |             |                 |

### Problem log

Write down anything that did not match the **Expected** column, or anything that felt wrong even if the test passed. A screenshot helps.

| No. | Test / step | What you did | What you saw | Severity (blocks go-live / should fix / minor) | Fixed in version | Retested ☐ |
| --- | ----------- | ------------ | ------------ | ---------------------------------------------- | ---------------- | ---------- |
| 1   |             |              |              |                                                |                  | ☐          |
| 2   |             |              |              |                                                |                  | ☐          |
| 3   |             |              |              |                                                |                  | ☐          |
| 4   |             |              |              |                                                |                  | ☐          |
| 5   |             |              |              |                                                |                  | ☐          |

A test that failed is run again after the fix, on a fresh UAT database, from Part A.

### Acceptance

By signing below, the client confirms that all twelve acceptance tests of SRS section 10.1 passed on the UAT server, and that any open problems in the Problem log are agreed as not blocking go-live.

|                | Client                       | Developer                |
| -------------- | ---------------------------- | ------------------------ |
| Name           |                              |                          |
| Role           |                              |                          |
| Signature      |                              |                          |
| Date           | \_\_\_\_/\_\_\_\_/20\_\_     | \_\_\_\_/\_\_\_\_/20\_\_ |
| Version tested | (git commit or release tag): |                          |

**Open problems agreed as not blocking go-live (numbers from the Problem log):** ______________________

---

_For the developer: the same steps are automated in `apps/e2e` (`pnpm e2e`). If a screen label in this checklist changes, update both, and the [user manual](USER_MANUAL.md)._
