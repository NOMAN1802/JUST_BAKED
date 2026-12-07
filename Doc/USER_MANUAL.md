# Just Baked: user manual

This manual is for the people who use Just Baked every day. Read **Part 1** first. Then read the part for your role:

| You are…          | You mostly…                                                          | Read      |
| ----------------- | -------------------------------------------------------------------- | --------- |
| **Store keeper**  | Enter purchases, opening stock, damage and stock counts              | Part 2    |
| **Kitchen staff** | Record production, oil batches and leftovers for your own kitchen    | Part 3    |
| **Manager**       | Approve records, keep recipes, import sales, read costs and reports  | Part 4    |
| **Admin**         | Set up lists, users and roles; change settings; fix approved records | Part 5    |
| Everyone          | Look something up in a report or fix a problem                       | Parts 6–7 |

The Admin can change what each role may do (Part 5.4). This manual describes the roles as they come out of the box.

New to Just Baked? Start with the **illustrated guide** and the **workflow video** in `Doc/manual/`
(`Just_Baked_User_Guide.pdf`, `Just_Baked_Workflow.mp4`). They walk through one working day with screenshots.
They are regenerated from the running app with `pnpm --filter @jb/e2e manual` then `pnpm --filter @jb/e2e manual:pdf`.

---

## Part 1. The basics

### 1.1 Signing in

1. Open the address your administrator gave you (for example `https://justbaked.example.com`).
2. Type your **username or email** and your **password**, then press **Sign in**.

- There is no sign-up. The Admin creates every account.
- **Forgot your password?** Ask the Admin to reset it.
- After **5 wrong passwords** in a row, the account is locked for **15 minutes**. The Admin can unlock it sooner.
- If you do nothing for **30 minutes**, you are signed out. Anything you had not saved is lost, so save drafts as you go.

To **change your password**, click your name at the top right and choose **Change password**. A password needs at least 8 characters, with a letter and a number. Changing it signs you out on your other devices.

### 1.2 Finding your way

- The **menu** on the left shows only the screens your role may use. If you open a screen you may not use, you see **No access**. Ask the Admin if you need it.
- The **bell** at the top right shows your notifications: low stock, records waiting for approval, and the answer to records you sent. Click one to open the record.
- **Dashboard** is the first screen after signing in. It shows stock value, how many records are waiting for approval, stock warnings and oil batches that have been open too long.

### 1.3 Money, quantities and dates

- Money is in taka (**৳**). Dates are **DD/MM/YYYY**, in Dhaka time.
- Every material has a **base unit** (kg, L or pc). Stock and cost are always kept in that unit. You can still type a purchase in another unit of the same kind (g, ml, dozen); it is converted for you.
- A record's date can't be in the future. You can **back-date** up to **3 days**; older dates need the Admin.

### 1.4 How records move: draft → approval → stock

Purchases, stock counts, damage, production, oil batches and some leftovers follow the same steps. The **Status** panel on the right of each record shows where it is.

| Status        | What it means                                                                  | Who acts next                     |
| ------------- | ------------------------------------------------------------------------------ | --------------------------------- |
| **Draft**     | Saved but not sent. Stock has not changed. Only you (or the Admin) can edit.   | You: **Send for approval**        |
| **Submitted** | Waiting for approval. It can no longer be edited.                              | Manager or Admin                  |
| **Approved**  | Stock has changed. The record is final and **can never be edited**.            | –                                 |
| **Rejected**  | Sent back with the approver's reason (shown in red). Stock has not changed.    | You: fix it with **Edit**, resend |
| **Reversed**  | An approved record was undone by the Admin, with a reason. Stock was put back. | –                                 |

Rules that always apply:

- **Stock changes only on approval.** Nothing you save as a draft or send moves stock.
- **You can't approve your own record.** Another approver must do it. (The screen says _"You entered this…, so another approver must decide."_)
- **Approved records are never edited.** A mistake is corrected with a reversal, a stock count or a new record. The Admin does reversals.
- **Stock never goes below zero.** If there is not enough stock, approval is refused and nothing changes.
- **Discard draft** deletes a draft you no longer need. Once a record has been sent, it can't be deleted.

### 1.5 Price tags (FIFO)

Every approved purchase line becomes a **price tag**: a quantity of one material with the cost per unit you actually paid, including your share of transport and other charges. When stock is used, damaged or sold, the **oldest price tag is used first** (FIFO). This is how Just Baked knows the real cost of everything you make. You can see a material's price tags on **Stock → Live stock**: click the material.

---

## Part 2. Store keeper

### 2.1 Opening stock (first day only)

**Stock → Opening stock** is for what is already in the store when you start using Just Baked.

1. Find each material, type the **Quantity** (in its base unit) and the **Cost per unit**, and press **Save** on that row.
2. Each row becomes the material's first price tag. A saved row can't be changed by the store keeper, so check it before saving. If a row is wrong, the Admin can **Correct** it, as long as none of that stock has been used yet.
3. When everything is in, the Admin presses **Lock opening stock**. After that store keepers can't add rows, and the Admin's corrections ask for a reason. The Admin can **Unlock** it if something was missed.

### 2.2 Recording a purchase

**Purchases → New purchase**

1. Pick the **Date**, the **Supplier**, and type the supplier's **Invoice number** (optional) and a **Note** (optional).
2. Under **Items**, press **Add item** for each material: pick the **Material**, the **Unit**, the **Quantity** and the **Price per unit (৳)**. The amount is worked out for you.
3. Under **Extra charges**, press **Add charge** for transport, labour and the like. These are shared over the items by value and become part of each item's cost.
4. Under **Attachment (optional)**, press **Choose file** to add a photo or scan of the supplier's invoice or receipt: one **PDF, JPEG or PNG** file of up to **5 MB**.
5. Press **Save draft** to finish later, or **Save and send for approval**.

After saving, the purchase shows the **cost per unit** of each line including charges. A price that differs from the last price paid by more than **10%** is flagged (**One price differs**), so the approver can check it. The purchase gets a number such as `PUR-000123`.

If the Manager **rejects** it, you get a notification with the reason. Open the purchase, press **Edit**, fix it and send it again.

The purchase page shows the attachment under **Attachment**. Anyone who can see the purchase can press **Open** to view it. While the purchase is a draft or has been rejected, the person who entered it (or the Admin) can also **Replace** or **Remove** it, or **Attach file** if there is none. Once it is sent for approval, the attachment is locked with the rest of the purchase.

### 2.3 Damage

**Stock → Damage → New damage record** is for goods that are spoiled, damaged or expired.

1. Pick the **Date** and a **Reason** (Spoiled, Damaged, Expired…).
2. Add each material and the quantity lost. You can't enter more than is in stock.
3. Save, then send for approval. When approved, the stock leaves (oldest price tag first) and its cost is recorded as damage.

### 2.4 Stock count

**Stock → Stock count → New stock count** is for after a physical count.

1. Pick the **Date** and the reason **Physical count difference**.
2. Add each material you counted and type what is really there in **Counted**. **System stock** and the **Difference** are shown next to it. Leave a material blank if you did not count it.
3. Save, then send for approval.

The difference is worked out again when the Manager approves, in case stock moved in between. A shortage leaves stock (oldest price tag first). An extra quantity is added as a new price tag at the cost of the latest one (or the material's usual price if there is none).

### 2.5 Checking stock

- **Stock → Live stock**: every material, how much is in stock, its value and average cost. Filter by **Category** or by **Warnings** (low or out of stock). Click a material to see its **Price tags**, every **Movement**, and its **Price history**.
- **Stock → Daily sheet**: for one day, each material's opening, purchased, used, damaged, adjusted and closing stock. Tick **Show value (৳) instead of quantity** to see money. **Download** gives an Excel file.
- A material at or below its **low-stock limit** shows a warning, and you get a notification. Out of stock shows in red.

---

## Part 3. Kitchen staff

You see only **your own kitchen's** records. The kitchen screens have large buttons and work on a 10-inch tablet.

### 3.1 Recording production

**Production → New production**

1. **What did you make?** Search for the food item and tap it. (Only items with an active recipe appear.)
2. Set the **Date** and the **Number of batches**. The ingredients are filled in from the recipe, times the number of batches.
3. Change an ingredient only if you really used a different amount. If it differs from the recipe by more than **5%**, you are asked for a short reason.
4. Type the **Actual output**: how much was really made. The screen shows the planned output and the **yield** (actual against plan).
5. If a recipe line says **From oil batch**, pick the open oil batch you fried in. If there is none, press **Open one** (see 3.2).
6. **Extra costs** (gas, labour, packaging) come from the recipe; change them only if they were different.
7. Press **Send for approval**, or **Save draft** to finish later.

When the Manager approves, the ingredients leave the store (oldest price tags first) and the food enters **finished stock** with its real cost. If there isn't enough of an ingredient, approval is refused with a list of what is short: buy or make it, then ask for approval again.

A production that fried in an oil batch has a **provisional** cost until the oil batch closes; then its cost becomes final.

### 3.2 Oil batches

Frying oil is used by many productions over several days, so it is handled as a batch.

**Open a batch: Oil batches → Open oil batch**

1. Pick the oil, type the **Quantity** taken from the store and the **Date**.
2. **Send for approval**. When approved, the oil leaves the store and the batch is **open**.

**While it is open**

- Productions that fry in it pick it on their **From oil batch** lines (3.1).
- Need more oil? Open the batch and press **Top up**. The extra oil is issued when the Manager approves.

**Close the batch** when the oil is finished or changed: open the batch, press **Close batch**.

1. Type the **Oil left in the pan** and say what happens to it: **Carry into a new batch**, **Return to the store**, or **Throw away**.
2. Choose how to **share the cost**: **By amount of food made** (the default) or **By staff estimate (%)**, where you type each production's share.
3. Press **Close and share the cost**. The batch closes and each production gets its share of the oil cost.

Throwing oil away needs a reason and the Manager's approval: the button becomes **Send discard for approval**. If the Manager refuses, the batch stays open and you can close it another way.

A batch open longer than **7 days** is flagged on the dashboard.

### 3.3 Leftovers

At the end of the day: **Leftovers → Record leftover**.

1. **What is left?** Search for the food item and tap it. Type the **Quantity left** and the **Date**.
2. **What happens to it?**
   - **Keep for tomorrow**: stays in finished stock. Nothing moves.
   - **Turn into another item**: pick what it **Becomes** (a prepared item, for example bread into breadcrumbs) and the **Quantity made**.
   - **Staff meal** or **Waste**: it leaves finished stock and its cost is recorded as staff meal or waste.
3. Press **Save leftover**.

A leftover worth more than **৳1,000** that leaves stock waits for the Manager's approval. Smaller ones are saved straight away.

### 3.4 Returning unused material

If ingredients were taken out for a production but not used, open the approved production and press **Return unused material**. Pick the material and the quantity. It goes back into the store, into the same price tags it came from.

### 3.5 Finished stock

**Finished stock** shows each food item in stock, its average cost, and warnings. **Daily sheet** shows a day's opening, produced, sold, used, converted, staff meal, wasted and closing quantities.

---

## Part 4. Manager

### 4.1 Approvals

**Approvals** lists everything waiting for you: purchases, damage and stock counts, production, oil batches, oil top-ups, oil discards and leftovers. You also get a notification for each one.

Open a record, check it, and press:

- **Approve** (the button says what it does, for example **Approve and add to stock** or **Approve and issue oil**), or
- **Reject**, and type the reason. The record goes back to the person who entered it, with your reason.

Things to check before approving:

- **Purchases**: prices flagged as different from the last price; the supplier and invoice number (press **Open** under **Attachment** to compare with the supplier's invoice).
- **Production**: the actual output and yield; ingredient lines with a reason (they differ from the recipe).
- **Stock counts**: large differences.
- **Oil discards**: the reason given.

You can't approve a record you entered yourself. Another approver (another Manager or the Admin) must do it.

### 4.2 Recipes

**Recipes → New recipe**

1. Pick the **Food item**, the **Batch size** and its **Unit** (what one batch makes; used for planned output and yield).
2. Under **Ingredients**, press **Add ingredient** for each raw material or prepared item, with the quantity for one batch. Tick **From oil batch** for frying oil.
3. Under **Default extra costs**, add gas, labour, packaging and so on. Monthly amounts are not added here; they are spread at month end (4.5).
4. Press **Save recipe**.

A recipe shows its **estimated cost** from today's price tags. Changing a recipe that has already been used saves a **new version**; old productions keep the version they used. **Copy to another item** starts a recipe for a similar item. **Switch off** stops a recipe being used for new production.

### 4.3 Sales

Sales take food out of finished stock (oldest first) and record the cost of goods sold, so the margin is real.

**Importing a file: Sales import → Import runs → Import file**

1. Choose a **.csv** or **.xlsx** file (up to 7 MB), with one row per sale line and a header row.
2. The columns are matched by name. The file needs `sale_date` (DD/MM/YYYY), `receipt_no`, `item_code` or `item_name`, `quantity` and `net_amount`. If your till uses other names, match each column by hand and save it as a **column map** for next time.
3. Each row shows **New**, **Needs mapping**, **Already imported** or **Error**. Press **Import**.

The same sale is never imported twice, so importing the same file again is safe. Rows that could not be read can be downloaded (**Download to fix**), corrected and imported again.

**Item mapping**: a sale whose item code is not a food item code here waits under **Item mapping**. Pick the food item it is (**Map to**) once; its waiting sales import straight away and later ones match on their own.

**Manual entry**: if the till was offline, **Sales import → Manual entry** lets you type a day's sales: item, quantity and amount.

**Sales app**: the automatic link to the sales app shows **Not connected** until its details arrive from the supplier. Use file import meanwhile.

If finished stock was short, the sale is still imported and flagged **Stock short**. Check production for that day.

### 4.4 Dashboard

The Manager and Admin dashboard shows, for the chosen dates, branch, kitchen and section:

- purchase, production cost, sales, gross margin, stock value and waste cost;
- charts of sales against production cost and margin, purchase by category and by supplier, production cost by section, waste and staff meals, and items by margin;
- a **price trend**: pick a material to see what it cost on each purchase.

**Show table** switches any chart to the numbers.

### 4.5 Costing

**Costing** has three tabs. They follow the report rules in Part 6: the Admin sees all three; the Manager sees **Variance** only (it is a production report); the Store keeper and kitchen staff don't see Costing.

- **Cost breakdown**: for each food item, how the cost builds up: purchase price, purchase charges, prepared items, oil share and extra costs; then output, unit cost, waste, staff meals, sales and margin. **Download** gives Excel.
- **Variance**: each production against its recipe: the recipe estimate against the actual cost, and the planned against the actual output. The biggest gaps come first.
- **Month end**: monthly costs (rent, electricity and so on, set up as "Monthly amount" extra costs) are shared over the month's approved production in proportion to material cost. This runs by itself at 00:30 on the 1st. Until then, the month shows an **estimate** based on the previous month. The Admin can run it by hand with the real amounts.

### 4.6 Master lists

Managers can add and edit materials, suppliers, food items and the other lists under **Setup** (see 5.1). Only the Admin changes settings, users and roles.

---

## Part 5. Admin

### 5.1 Setup lists

**Setup** holds every list the other screens pick from:

| Group                       | Lists                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Organisation**            | Branches, stores, kitchens, sections (Restaurant, Bakery, Catering, Frozen Food)                                         |
| **Buying**                  | Units and conversions, material categories, raw materials (base unit, usual price, low-stock limit, reusable), suppliers |
| **Kitchen**                 | Food item categories, food items (section, unit, weight per unit, low-stock limit, prepared item)                        |
| **Costing and stock rules** | Extra cost types (per batch, percent of material, or monthly amount), leftover actions, damage and adjustment reasons    |

Each list can be searched, edited, **exported** to Excel and **imported** from Excel:

1. Press **Import**, download the **Template** (it has the right columns and a "How to fill" sheet), fill it in, and upload it.
2. Every row is checked before anything is saved. Rows that match an existing code or name are updated; the rest are added. Nothing is deleted.
3. Rows with problems are skipped; **Download errors** gives you a file to fix and import again.

A record that has been used can't be deleted. **Switch off** instead: it stays in history but can't be picked for new entries.

Things to get right before go-live:

- **Raw materials**: the base unit, the **usual price** (used until real purchases arrive) and the **low-stock limit**. Tick **Reusable** for frying oil. **Kg per piece** is only for items bought by count and used by weight, like eggs.
- **Food items**: tick **Prepared item** for things made by a recipe and used in other recipes (dough, sauces). **Weight per unit** is used to share frying-oil cost by weight.

### 5.2 Company and system settings

**Setup → Company and system settings**. Changes apply at once and are recorded in the audit log.

| Setting                                            | Default                |
| -------------------------------------------------- | ---------------------- |
| Company name and logo (PNG, JPEG or SVG, < 200 KB) | Just Baked, no logo    |
| Sign out after idle                                | 30 minutes             |
| Failed sign-ins before lock / lock for             | 5 / 15 minutes         |
| Default oil cost split                             | By weight of food made |
| Remind about open oil batches after                | 7 days                 |
| Ask for a reason when usage differs by more than   | 5%                     |
| Flag purchase prices that differ by more than      | 10%                    |
| Leftovers need approval above                      | ৳1,000                 |
| Allow back-dating up to                            | 3 days                 |
| Pull sales from the sales app every                | 60 minutes             |

The logo and company name appear on every report and PDF.

**Notifications** (on the same page) sets which roles see each kind of notification: low stock, out of stock, approval requests, approval results, failed sales imports and unmapped sales items.

### 5.3 Users

**Users & roles → Users → New user**: full name, username, email (optional), phone, **role**, branch, and **kitchen** (needed for kitchen staff, who only see their own kitchen). Set a first password and give it to the person; ask them to change it.

- **Reset** sets a new password for someone who forgot theirs.
- **Unlock** lets a locked-out user try again at once.
- Untick **Active** when someone leaves. They can no longer sign in, but their records keep their name.

### 5.4 Roles

**Users & roles → Roles**. Four roles come built in: Admin, Manager, Store keeper and Kitchen staff. Open a role to tick what it may do in each area (view, create, edit, approve, delete, export). **Own kitchen only** limits a role to its user's kitchen. The Admin role always has everything and can't be changed. Changes apply on the user's next action.

By default:

| Area                     | Manager            | Store keeper       | Kitchen staff      |
| ------------------------ | ------------------ | ------------------ | ------------------ |
| Purchases                | view, approve      | view, create, edit | –                  |
| Opening stock            | –                  | view, create       | –                  |
| Damage and stock count   | view, approve      | view, create, edit | –                  |
| Recipes                  | view, create, edit | –                  | view               |
| Production, oil batches  | view, approve      | –                  | view, create, edit |
| Leftovers                | view, approve      | –                  | view, create       |
| Finished stock           | view               | –                  | view               |
| Sales import and mapping | view, create, edit | –                  | –                  |
| Master data              | view, create, edit | view               | –                  |
| Dashboard (full)         | yes                | –                  | –                  |
| Reports and Costing      | stock, production  | stock              | –                  |

**Delete** on purchases and production is what allows a **reversal**; by default only the Admin has it.

### 5.5 Admin-only jobs

- **Lock, unlock and correct opening stock** (2.1).
- **Back-dated entries** older than the back-dating limit.
- **Reversing an approved record**: open the approved purchase or production, press **Reverse purchase** or **Reverse production**, and give a reason. The stock goes back to the price tags it came from. A production can be reversed only while none of its output has been used or sold.
- **Month end by hand**: **Costing → Month end**, with the real monthly amounts (4.5).

### 5.6 Audit log

**Audit log** lists every change, approval and sign-in: who, when, and the values **Before** and **After**. Filter by user, record, action and dates. Entries can't be edited or deleted.

---

## Part 6. Reports

**Reports**: pick a report, set the filters (dates, branch, kitchen, section, group by), read it on screen, or download it as **Excel** or **PDF** (A4, with the company name, logo, filters, print date and page numbers).

| Report                        | Shows                                                          | Admin | Manager | Store keeper |
| ----------------------------- | -------------------------------------------------------------- | :---: | :-----: | :----------: |
| Purchases                     | Purchases by date, supplier and material                       |   ✓   |         |              |
| Price variance                | Prices that differ from the previous price                     |   ✓   |         |              |
| Current stock and value       | What is in stock now and its value                             |   ✓   |    ✓    |      ✓       |
| Daily stock sheet             | Opening, in, out and closing per material for a day            |   ✓   |    ✓    |      ✓       |
| Stock ledger                  | Every stock movement of a material                             |   ✓   |    ✓    |      ✓       |
| Damage and stock adjustments  | Approved damage and count differences, with value              |   ✓   |    ✓    |      ✓       |
| Low-stock history             | When materials went low or out, and when that ended            |   ✓   |    ✓    |      ✓       |
| Production                    | Approved production, output, yield and cost                    |   ✓   |    ✓    |              |
| Planned vs actual ingredients | Recipe quantities against what was used                        |   ✓   |    ✓    |              |
| Recipe cost variance          | Recipe estimate against actual cost                            |   ✓   |    ✓    |              |
| Oil batches                   | Oil issued, used, carried, returned and discarded; cost shares |   ✓   |    ✓    |              |
| Daily finished-food sheet     | Opening, produced, sold, used and closing per food item        |   ✓   |    ✓    |              |
| Leftovers and waste           | Leftovers by action, with waste and staff-meal cost            |   ✓   |    ✓    |              |
| Cost breakdown                | How each item's cost builds up                                 |   ✓   |         |              |
| Sales and margin              | Sales, cost of goods sold and margin per item                  |   ✓   |         |              |

Kitchen staff have no reports.

---

## Part 7. When something goes wrong

| You see                                                | What to do                                                                                   |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| **No access** / _Your role cannot open this screen_    | Your role doesn't include this screen. Ask the Admin.                                        |
| You were signed out                                    | You were idle for 30 minutes. Sign in again; unsaved work is lost.                           |
| Account locked                                         | Wait 15 minutes, or ask the Admin to **Unlock** you.                                         |
| _Dates more than 3 days back need the Admin_           | Ask the Admin to enter it, or use a later date.                                              |
| _The date cannot be after today_                       | Pick today or an earlier date.                                                               |
| **Not enough stock to approve**                        | An ingredient is short. Buy or make it (or fix the stock with a count), then approve again.  |
| _This record is approved and can no longer be changed_ | Approved records are final. Ask the Admin about a reversal, or correct it with a new record. |
| You can't approve a record                             | You entered it yourself. Another approver must do it.                                        |
| A material you need isn't in the list                  | It may be switched off or not set up. Ask the Manager or Admin to add it under **Setup**.    |
| Production: _No food item has an active recipe yet_    | Ask the Manager to add or switch on the recipe.                                              |
| Oil batch: _No material is marked as reusable_         | Ask the Admin to tick **Reusable** on the oil under **Setup → Raw materials**.               |
| Sales row **Needs mapping**                            | Map the item once under **Sales import → Item mapping**.                                     |
| Sales line **Stock short**                             | More was sold than was recorded as made. Check that day's production and leftovers.          |
| A cost says **provisional**                            | It used an oil batch that is still open. It becomes final when the batch closes.             |

If something looks wrong and none of this helps, note the record number (for example `PUR-000123`), the time, and what you did, and tell the Admin.

---

## Words used in Just Baked

| Word                   | Meaning                                                                           |
| ---------------------- | --------------------------------------------------------------------------------- |
| **Base unit**          | The unit a material's stock and cost are kept in (kg, L or pc).                   |
| **Price tag (lot)**    | One batch of stock with the cost per unit actually paid. Used oldest first.       |
| **FIFO**               | First in, first out: the oldest price tag is used first.                          |
| **Landed cost**        | The price paid plus the item's share of transport and other purchase charges.     |
| **Prepared item**      | Something made by a recipe and used in other recipes, like dough or sauce.        |
| **Batch**              | One run of a recipe. A production can be several batches.                         |
| **Yield**              | Actual output as a percentage of the planned output.                              |
| **Oil batch**          | Frying oil issued once and shared by the productions that use it.                 |
| **Provisional cost**   | A cost that will still change, because its oil batch is still open.               |
| **Extra cost**         | A non-material production cost: gas, labour, packaging, or a monthly amount.      |
| **Cost of goods sold** | The cost of the finished food that was sold, oldest first.                        |
| **Gross margin**       | Sales minus the cost of goods sold.                                               |
| **Reversal**           | Undoing an approved record with a reason; the stock goes back where it came from. |
