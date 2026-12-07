import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { Api, db, resetData, type Username } from '../src/fixtures';
import { PASSWORD, WEB_URL } from '../src/env';
import { dmy } from '../src/scenario';
import { OUT_DIR, Studio } from './studio';

/**
 * Not a test: records the illustrated user guide (Doc/manual/img/*.png) and the frames of the
 * workflow video, by working through one day at Just Baked as each role would.
 * Run with `pnpm --filter @jb/e2e manual`; it also builds Doc/manual/Just_Baked_Workflow.mp4.
 */

const daysAgo = (n: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(
    new Date(Date.now() - n * 86_400_000),
  );

/** Emphasis inside a caption. */
const em = (t: string) => `<em>${t}</em>`;

export const NAMES: Record<Username, string> = {
  admin: 'Nadia (Admin)',
  boss: 'Karim (Manager)',
  store: 'Rafiq (Store keeper)',
  cook: 'Salma (Kitchen)',
};

/** Demo master data and two days of history, so every screen has something to show. */
const seedDemo = async () => {
  await resetData();
  for (const [username, name] of Object.entries(NAMES))
    await db().user.update({ where: { username }, data: { name } });

  const unit = async (symbol: string) =>
    (await db().unit.findUniqueOrThrow({ where: { symbol } })).id;
  const [kg, pc, litre] = [await unit('kg'), await unit('pc'), await unit('L')];
  const cat = async (name: string) =>
    (await db().materialCategory.upsert({ where: { name }, update: {}, create: { name } })).id;
  const dry = await cat('Dry goods');
  const oilCat = await cat('Oil');
  const fresh = await cat('Fresh');

  const material = async (
    code: string,
    name: string,
    categoryId: string,
    baseUnitId: string,
    lowStockLimit: string,
    isReusable = false,
  ) =>
    (
      await db().material.create({
        data: {
          code,
          name,
          categoryId,
          baseUnitId,
          lowStockLimit,
          isReusable,
          purchaseUnits: { create: [{ unitId: baseUnitId }] },
        },
      })
    ).id;
  const m = {
    flour: await material('FLOUR', 'Flour', dry, kg, '20'),
    sugar: await material('SUGAR', 'Sugar', dry, kg, '10'),
    butter: await material('BUTTER', 'Butter', fresh, kg, '4'),
    eggs: await material('EGGS', 'Eggs', fresh, pc, '60'),
    chicken: await material('CHICKEN', 'Chicken fillet', fresh, kg, '8'),
    bun: await material('BUN', 'Burger bun', dry, pc, '40'),
    oil: await material('OIL', 'Frying oil', oilCat, litre, '10', true),
  };
  const rahman = (await db().supplier.create({ data: { name: 'Rahman Traders' } })).id;
  const poultry = (await db().supplier.create({ data: { name: 'Fresh Poultry House' } })).id;

  const bakery = await db().section.findUniqueOrThrow({ where: { name: 'Bakery' } });
  const restaurant = await db().section.findUniqueOrThrow({ where: { name: 'Restaurant' } });
  const cakes = await db().itemCategory.create({ data: { name: 'Cakes' } });
  const burgers = await db().itemCategory.create({ data: { name: 'Burgers' } });
  const food = (code: string, name: string, categoryId: string, sectionId: string) =>
    db().foodItem.create({ data: { code, name, categoryId, sectionId, unitId: pc } });
  const cake = await food('CAKE', 'Sponge cake', cakes.id, bakery.id);
  const burger = await food('CB-01', 'Chicken Burger', burgers.id, restaurant.id);

  const api = {
    admin: await Api.as('admin'),
    store: await Api.as('store'),
    boss: await Api.as('boss'),
    cook: await Api.as('cook'),
  };

  const buy = async (
    date: string,
    supplierId: string,
    invoiceNo: string,
    lines: [string, string, string, string][],
    charges: { kind: string; amount: string }[] = [],
  ) => {
    const p = await api.store.post<{ id: string }>('/purchases', {
      date,
      supplierId,
      invoiceNo,
      lines: lines.map(([materialId, unitId, qty, unitPrice]) => ({
        materialId,
        unitId,
        qty,
        unitPrice,
      })),
      charges,
    });
    await api.store.post(`/purchases/${p.id}/submit`);
    await api.boss.post(`/purchases/${p.id}/approve`);
  };
  await buy(
    daysAgo(3),
    rahman,
    'RT-2240',
    [
      [m.flour, kg, '40', '60'],
      [m.sugar, kg, '20', '110'],
      [m.butter, kg, '8', '750'],
      [m.eggs, pc, '240', '12'],
      [m.bun, pc, '150', '15'],
    ],
    [{ kind: 'transport', amount: '300' }],
  );
  await buy(daysAgo(2), poultry, 'FP-0871', [
    [m.chicken, kg, '15', '380'],
    [m.oil, litre, '20', '185'],
  ]);

  const recipe = (foodItemId: string, expectedOutput: string, lines: [string, string, string][]) =>
    api.admin.post('/recipes', {
      foodItemId,
      batchQty: '1',
      batchUnitId: kg,
      expectedOutput,
      lines: lines.map(([ingredientId, qty, unitId]) => ({
        ingredientType: 'material',
        ingredientId,
        qty,
        unitId,
      })),
    });
  await recipe(cake.id, '24', [
    [m.flour, '2', kg],
    [m.sugar, '1.5', kg],
    [m.butter, '1', kg],
    [m.eggs, '30', pc],
  ]);
  await recipe(burger.id, '20', [
    [m.chicken, '2.4', kg],
    [m.bun, '20', pc],
  ]);

  const produce = async (date: string, foodItemId: string, actualOutput: string) => {
    const p = await api.cook.post<{ id: string }>('/production', {
      date,
      foodItemId,
      batches: '1',
      actualOutput,
      oilBatchId: null,
    });
    await api.cook.post(`/production/${p.id}/submit`);
    await api.boss.post(`/production/${p.id}/approve`);
  };
  await produce(daysAgo(2), cake.id, '24');
  await produce(daysAgo(2), burger.id, '20');
  await produce(daysAgo(1), cake.id, '23');
  await produce(daysAgo(1), burger.id, '19');
};

const SALES_HEADER =
  'sale_date,sale_time,receipt_no,line_no,item_code,item_name,quantity,unit_price,discount,net_amount,outlet';

test('record the illustrated guide and the workflow video', async ({ browser }) => {
  test.setTimeout(30 * 60_000);
  await seedDemo();

  const context = await browser.newContext({
    baseURL: WEB_URL,
    locale: 'en-GB',
    timezoneId: 'Asia/Dhaka',
    viewport: { width: 1366, height: 768 },
  });
  const s = await Studio.open(context);
  const page = s.page;
  const shots: Record<string, string> = {};
  const shot = async (key: string, opts?: Parameters<Studio['shot']>[1]) => {
    shots[key] = await s.shot(key, opts);
  };

  const signIn = async (user: Username, step: string) => {
    await page.goto('/login');
    await s.caption(
      step,
      `Sign in as ${em(NAMES[user])}. Everyone has their own account and sees only the screens of their role.`,
    );
    await s.type(page.getByLabel('Username or email'), user);
    await s.type(page.getByLabel('Password', { exact: true }), PASSWORD);
    await s.click(page.getByRole('button', { name: 'Sign in' }), 400);
    await expect(page).not.toHaveURL(/\/login/);
    await s.wait(1800);
  };
  const signOut = async () => {
    if (await page.getByRole('dialog').count()) await page.goto('/');
    await s.caption('', '');
    // A toast at the top right covers the user menu until it fades.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 15_000 });
    await s.click(page.locator('header button[aria-haspopup="menu"]'), 500);
    await s.click(page.getByRole('menuitem', { name: 'Sign out' }), 800);
    await expect(page).toHaveURL(/\/login/);
  };

  await page.goto('/login');
  await s.startRecording();

  // ── Intro ──
  await s.card(
    'Just Baked · Supply management',
    'From purchase to profit',
    'One working day: buy materials, approve, cook, sell, and see the true cost and margin.',
    4500,
  );
  await shot('login');

  // ── 1. Store keeper records a purchase ──
  await s.card(
    'Step 1 · Store keeper',
    'Record a purchase',
    'Rafiq enters the supplier’s invoice.',
  );
  await signIn('store', 'Step 1 · Store keeper');
  await shot('dashboard-store');
  await s.caption(
    'Step 1 · Store keeper',
    `Open ${em('Purchases')} and press ${em('New purchase')}.`,
  );
  await s.click(page.getByRole('link', { name: 'Purchases', exact: true }), 1200);
  await shot('purchases-list');
  await s.click(
    page
      .getByRole('link', { name: /New purchase/ })
      .or(page.getByRole('button', { name: /New purchase/ }))
      .first(),
    1200,
  );
  await s.caption('Step 1 · Store keeper', 'Pick the supplier and type the invoice number.');
  await s.select(page.getByLabel('Supplier'), 'Rahman Traders');
  const invoice = page.getByLabel(/Invoice/);
  if (await invoice.count()) await s.type(invoice.first(), 'RT-2291');
  await s.caption(
    'Step 1 · Store keeper',
    'Add each item: material, quantity and price. The amount is worked out for you.',
  );
  await s.select(page.getByLabel('Material 1'), 'FLOUR · Flour');
  await s.type(page.getByLabel('Quantity 1'), '25');
  await s.type(page.getByLabel('Price 1'), '65');
  await s.click(page.getByRole('button', { name: 'Add item' }));
  await s.select(page.getByLabel('Material 2'), 'SUGAR · Sugar');
  await s.type(page.getByLabel('Quantity 2'), '10');
  await s.type(page.getByLabel('Price 2'), '115');
  await s.caption(
    'Step 1 · Store keeper',
    `Transport and labour go under ${em('Extra charges')}. They are shared over the items and become part of their cost.`,
  );
  await s.click(page.getByRole('button', { name: 'Add charge' }));
  await page.getByLabel('Charge type 1').selectOption('transport');
  await s.type(page.getByLabel('Charge amount 1'), '150');
  await s.wait(800);
  await shot('purchase-form', { fullPage: true });
  await s.caption(
    'Step 1 · Store keeper',
    'Send it for approval. Stock does not change until a Manager approves.',
  );
  await s.click(page.getByRole('button', { name: 'Save and send for approval' }), 1500);
  await expect(page).toHaveURL(/\/purchases\/[0-9a-f-]{36}$/);
  const purchasePath = new URL(page.url()).pathname;
  await shot('purchase-submitted', { fullPage: true });
  await s.wait(1500);
  await signOut();

  // ── 2. Manager approves ──
  await s.card(
    'Step 2 · Manager',
    'Check and approve',
    'Karim sees everything waiting for him in one list.',
  );
  await signIn('boss', 'Step 2 · Manager');
  await shot('dashboard-manager');
  await s.caption(
    'Step 2 · Manager',
    `${em('Approvals')} lists every record waiting for a decision.`,
  );
  await s.click(page.getByRole('link', { name: /^Approvals/ }), 1500);
  await shot('approvals');
  const pending = page
    .locator('main')
    .getByText(/PUR-\d+/)
    .first();
  if (await pending.count()) await s.click(pending, 1500);
  if (!page.url().includes('/purchases/')) await page.goto(purchasePath);
  await s.caption(
    'Step 2 · Manager',
    'Each line shows its real cost per unit, including its share of the transport charge.',
  );
  await s.wait(2500);
  await shot('purchase-review', { fullPage: true });
  await s.caption(
    'Step 2 · Manager',
    'Approve: the stock is added as a new price tag for each material.',
  );
  await s.click(page.getByRole('button', { name: 'Approve and add to stock' }), 1500);
  await expect(page.getByText('Approved; stock added')).toBeVisible();
  await s.wait(1200);
  await shot('purchase-approved', { fullPage: true });

  await s.caption(
    'Step 2 · Manager',
    `${em('Live stock')} shows what is in the store right now, and its value.`,
  );
  await s.click(page.getByRole('link', { name: 'Live stock' }).first(), 1800).catch(async () => {
    await page.goto('/stock/live');
  });
  if (!page.url().endsWith('/stock/live')) await page.goto('/stock/live');
  await s.wait(1200);
  await shot('live-stock');
  await s.caption(
    'Step 2 · Manager',
    'Click a material to see its price tags. The oldest tag is always used first (FIFO).',
  );
  await s.click(page.getByRole('row', { name: /Flour/ }), 2200);
  await shot('price-tags');
  const drawer = page.getByRole('dialog');
  const close = drawer.getByRole('button', { name: /close/i }).first();
  if (await close.count()) await s.click(close, 600);
  else await page.goto('/stock/live');
  await expect(drawer).toHaveCount(0);
  await signOut();

  // ── 3. Kitchen records production ──
  await s.card(
    'Step 3 · Kitchen',
    'Cook and record production',
    'Salma records today’s sponge cakes on the kitchen tablet.',
  );
  await signIn('cook', 'Step 3 · Kitchen');
  await shot('dashboard-kitchen');
  await s.caption(
    'Step 3 · Kitchen',
    `Open ${em('Production')} and start a new batch. Large buttons make it easy on a tablet.`,
  );
  await page.goto('/production/new');
  await s.wait(1500);
  await shot('production-pick');
  await s.click(page.getByRole('button', { name: /Sponge cake/ }), 1200);
  await s.caption(
    'Step 3 · Kitchen',
    'The recipe fills in the materials. Type how many came out; the yield is shown at once.',
  );
  await s.type(page.getByRole('textbox', { name: 'Actual output', exact: true }), '22');
  await s.wait(1500);
  await shot('production-form', { fullPage: true });
  await s.caption(
    'Step 3 · Kitchen',
    'Send it for approval. Materials leave the store only when it is approved.',
  );
  await s.click(page.getByRole('button', { name: 'Send for approval' }), 1500);
  await expect(page).toHaveURL(/\/production\/[0-9a-f-]{36}$/);
  const productionPath = new URL(page.url()).pathname;
  await signOut();

  // ── 4. Manager approves production ──
  await s.card(
    'Step 4 · Manager',
    'Approve production',
    'Approval takes the materials out of the store at their real cost.',
  );
  await signIn('boss', 'Step 4 · Manager');
  await page.goto(productionPath);
  await s.wait(1200);
  await s.caption(
    'Step 4 · Manager',
    'Approve the batch: materials leave the store and the cakes go into finished stock.',
  );
  await s.click(page.getByRole('button', { name: 'Approve', exact: true }), 1500);
  await expect(page.getByText('Approved; output added to finished stock')).toBeVisible();
  await s.caption(
    'Step 4 · Manager',
    'Just Baked now knows the true cost of each cake, line by line, from the price tags used.',
  );
  await s.wait(2500);
  await shot('production-approved', { fullPage: true });
  await s.scroll(400);
  await s.wait(1500);
  await s.caption(
    'Step 4 · Manager',
    `${em('Finished stock')} shows the food ready to sell, at its cost.`,
  );
  await page.goto('/finished-stock');
  await s.wait(2000);
  await shot('finished-stock');
  await signOut();

  // ── 5. Sales import ──
  await s.card(
    'Step 5 · Admin',
    'Bring in the day’s sales',
    'Sales come from the till as a file. Nothing is typed by hand.',
  );
  await signIn('admin', 'Step 5 · Admin');
  await shot('dashboard-admin');
  await s.caption(
    'Step 5 · Admin',
    `Open ${em('Sales import')} and choose the file exported from the till.`,
  );
  await page.goto('/sales/import');
  await s.wait(1500);
  const d = dmy(daysAgo(0));
  const csv = [
    SALES_HEADER,
    `${d},10:15,R-20101,1,CAKE,Sponge cake,4,180,0,720,Main`,
    `${d},12:40,R-20102,1,CB-01,Chicken Burger,3,320,0,960,Main`,
    `${d},12:41,R-20102,2,CAKE,Sponge cake,2,180,0,360,Main`,
    `${d},13:05,R-20103,1,CB-01,Chicken Burger,5,320,40,1560,Main`,
    `${d},16:30,R-20104,1,CAKE,Sponge cake,6,180,0,1080,Main`,
    `${d},19:10,R-20105,1,CB-01,Chicken Burger,4,320,0,1280,Main`,
  ].join('\n');
  writeFileSync(path.join(OUT_DIR, 'sample-sales.csv'), csv + '\n');
  await page.locator('input[type=file]').setInputFiles({
    name: 'sales-today.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv + '\n'),
  });
  await expect(page.getByText(/will be saved/)).toBeVisible();
  await s.caption(
    'Step 5 · Admin',
    'A preview checks every line first. Lines already imported are skipped, so a file never counts twice.',
  );
  await s.wait(2500);
  await shot('sales-preview', { fullPage: true });
  await s.click(page.getByRole('button', { name: 'Import', exact: true }), 1800);
  await expect(page).toHaveURL(/\/sales\/runs\/[0-9a-f-]{36}$/);
  await s.caption(
    'Step 5 · Admin',
    'The food sold leaves finished stock, oldest first, so every sale carries its real cost.',
  );
  await s.wait(2500);
  await shot('sales-run', { fullPage: true });

  // ── 6. Cost, margin and reports ──
  await s.card(
    'Step 6 · Results',
    'See cost and margin',
    'Every number comes from the real price tags used.',
  );
  await s.caption('Step 6 · Results', `${em('Costing')} breaks down the cost of each item made.`);
  await page.goto('/costing');
  await s.wait(2500);
  await shot('costing', { fullPage: true });
  await s.scroll(500);
  await s.caption(
    'Step 6 · Results',
    `${em('Reports')}: sales and margin, stock, production, damage and more, as Excel or PDF.`,
  );
  await page.goto('/reports');
  await s.wait(2500);
  await shot('reports', { fullPage: true });
  await s.caption(
    'Step 6 · Results',
    'The Dashboard brings it together: stock value, approvals waiting, warnings and sales.',
  );
  await page.goto('/');
  await s.wait(3000);
  await shot('dashboard-admin-end', { fullPage: true });
  await s.scroll(500);
  await s.wait(1500);
  await s.caption('', '');
  await s.card(
    'Just Baked',
    'Buy · Approve · Cook · Sell · Know your margin',
    'Every step is recorded, approved and costed with FIFO.',
    4500,
  );
  await s.stopRecording();

  // ── Extra screens for the guide (not in the video) ──
  for (const [key, url] of [
    ['recipes', '/recipes'],
    ['daily-sheet', '/stock/daily'],
    ['opening-stock', '/stock/opening'],
    ['damage', '/stock/damage'],
    ['stock-count', '/stock/count'],
    ['oil-batches', '/oil-batches'],
    ['leftovers', '/leftovers'],
    ['sales-mapping', '/sales/mapping'],
    ['variance', '/costing/variance'],
    ['month-end', '/costing/month-end'],
    ['setup', '/setup'],
    ['users', '/users'],
    ['roles', '/roles'],
    ['audit', '/audit'],
  ] as const) {
    await page.goto(url);
    await s.wait(1500);
    await shot(key);
  }
  await page.goto('/recipes');
  await s.wait(1000);
  await page.getByText('Sponge cake').first().click();
  await s.wait(1500);
  await shot('recipe-detail', { fullPage: true });

  writeFileSync(path.join(OUT_DIR, 'shots.json'), JSON.stringify(shots, null, 2) + '\n');
  await context.close();
  console.info(`${Object.keys(shots).length} screenshots, ${s.frames.length} video frames`);
  const video = await s.encode(browser, path.join(OUT_DIR, 'Just_Baked_Workflow'));
  console.info(`video: ${video}`);
});
