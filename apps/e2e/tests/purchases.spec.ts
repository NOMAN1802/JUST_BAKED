import { expect, test } from '../src/fixtures';
import { setupWorld } from '../src/scenario';

test.describe('purchases (SRS 10.1)', () => {
  test('AT-02: ৳100 transport over lines worth ৳600 and ৳400 is split ৳60 and ৳40', async ({
    ref,
    signIn,
  }) => {
    await setupWorld(ref);

    // The store keeper enters the purchase on screen.
    const store = await signIn('store');
    await store.goto('/purchases/new');
    await store.getByLabel('Supplier').selectOption({ label: 'Rahman Traders' });
    await store.getByLabel('Material 1').selectOption({ label: 'FLOUR · Flour' });
    await store.getByLabel('Quantity 1').fill('10');
    await store.getByLabel('Price 1').fill('60');
    await store.getByRole('button', { name: 'Add item' }).click();
    await store.getByLabel('Material 2').selectOption({ label: 'SUGAR · Sugar' });
    await store.getByLabel('Quantity 2').fill('4');
    await store.getByLabel('Price 2').fill('100');
    await store.getByRole('button', { name: 'Add charge' }).click();
    await store.getByLabel('Charge type 1').selectOption('transport');
    await store.getByLabel('Charge amount 1').fill('100');
    await store.getByRole('button', { name: 'Save and send for approval' }).click();
    await expect(store).toHaveURL(/\/purchases\/[0-9a-f-]{36}$/);
    const purchasePath = new URL(store.url()).pathname;

    // The Manager approves; the charge becomes part of each item's cost by value.
    const boss = await signIn('boss');
    await boss.goto(purchasePath);
    await boss.getByRole('button', { name: 'Approve and add to stock' }).click();
    await expect(boss.getByText('Approved; stock added')).toBeVisible();

    const flour = boss.getByRole('row', { name: /Flour/ });
    const sugar = boss.getByRole('row', { name: /Sugar/ });
    await expect(flour).toContainText('৳60.00'); // 100 × 600 / 1,000
    await expect(flour).toContainText('৳66/kg'); // (600 + 60) / 10 kg
    await expect(sugar).toContainText('৳40.00'); // 100 × 400 / 1,000
    await expect(sugar).toContainText('৳110/kg'); // (400 + 40) / 4 kg
  });
});
