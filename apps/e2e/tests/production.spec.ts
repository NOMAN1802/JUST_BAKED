import type { Page } from '@playwright/test';
import { expect, stat, test } from '../src/fixtures';
import { buy, produce, recipe, setupWorld } from '../src/scenario';

/** The live-stock row of a material, and its "In stock" cell (code, material, category, in stock…). */
const stockRow = (page: Page, name: string) => page.getByRole('row', { name: new RegExp(name) });
const inStock = (page: Page, name: string) => stockRow(page, name).getByRole('cell').nth(3);

test.describe('production (SRS 10.1)', () => {
  test('AT-01 / AT-03 / AT-07: FIFO cost 950, stock moves only on approval, unit cost ÷ 38, yield 95%', async ({
    ref,
    signIn,
  }) => {
    const w = await setupWorld(ref);
    await buy(w, [{ materialId: w.ids.flour, qty: '10', unitPrice: '60' }]);
    await buy(w, [{ materialId: w.ids.flour, qty: '10', unitPrice: '70' }]);
    await recipe(w, w.ids.cake, [{ materialId: w.ids.flour, qty: '15' }], '40');

    // The cook records the batch on the kitchen screen: 40 expected, 38 came out.
    const cook = await signIn('cook');
    await cook.goto('/production/new');
    await cook.getByRole('button', { name: /Sponge cake/ }).click();
    await cook.getByRole('textbox', { name: 'Actual output', exact: true }).fill('38');
    await expect(cook.getByText('Yield 95% of plan')).toBeVisible(); // AT-07
    await cook.getByRole('button', { name: 'Send for approval' }).click();
    await expect(cook).toHaveURL(/\/production\/[0-9a-f-]{36}$/);
    const productionPath = new URL(cook.url()).pathname;

    // AT-03: sent but not approved, so the store still holds all 20 kg.
    const boss = await signIn('boss');
    await boss.goto('/stock/live');
    await expect(inStock(boss, 'Flour')).toHaveText('20 kg');

    await boss.goto(productionPath);
    await boss.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(boss.getByText('Approved; output added to finished stock')).toBeVisible();

    // AT-07: cost per piece = total cost ÷ 38 = 950 ÷ 38 = 25; yield 95%.
    await expect(stat(boss, 'Yield')).toContainText('95%');
    await expect(stat(boss, 'Cost per unit')).toContainText('৳25/pc');
    // AT-01: 10 kg from the ৳60 tag and 5 kg from the ৳70 tag = ৳950.
    const flourLine = boss.getByRole('row', { name: /Flour/ });
    await expect(flourLine).toContainText('৳950.00');
    await expect(flourLine).toContainText('P-000001');
    await expect(flourLine).toContainText('P-000002');

    // AT-03 / AT-01: after approval 5 kg are left, all of it at ৳70.
    await boss.goto('/stock/live');
    await expect(inStock(boss, 'Flour')).toHaveText('5 kg');
    await stockRow(boss, 'Flour').click();
    const drawer = boss.getByRole('dialog', { name: 'Flour' });
    await expect(drawer.getByRole('row', { name: /P-000002/ })).toContainText('5 / 10 kg');
    await expect(drawer.getByRole('row', { name: /P-000002/ })).toContainText('৳70/kg');
  });

  test('AT-04: approval is blocked with a shortage list and nothing moves', async ({
    ref,
    signIn,
  }) => {
    const w = await setupWorld(ref);
    await buy(w, [
      { materialId: w.ids.flour, qty: '10', unitPrice: '60' },
      { materialId: w.ids.sugar, qty: '5', unitPrice: '100' },
    ]);
    await recipe(
      w,
      w.ids.cake,
      [
        { materialId: w.ids.sugar, qty: '1' },
        { materialId: w.ids.flour, qty: '15' },
      ],
      '40',
    );
    const p = await produce(w, w.ids.cake, { actualOutput: '40', approve: false });

    const boss = await signIn('boss');
    await boss.goto(`/production/${p.id}`);
    await boss.getByRole('button', { name: 'Approve', exact: true }).click();
    const blocked = boss.getByRole('alert').filter({ hasText: 'Approval blocked' });
    await expect(blocked).toContainText('Flour');
    await expect(blocked).toContainText('need 15 kg · have 10 kg · short 5 kg');
    await expect(blocked).not.toContainText('Sugar');

    // Nothing moved.
    await boss.goto('/stock/live');
    await expect(inStock(boss, 'Flour')).toHaveText('10 kg');
    await expect(inStock(boss, 'Sugar')).toHaveText('5 kg');
  });
});
