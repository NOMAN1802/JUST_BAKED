import { expect, test } from '../src/fixtures';
import { buy, produce, recipe, setupWorld } from '../src/scenario';

test.describe('leftovers (SRS 10.1)', () => {
  test('AT-11: 3 cakes wasted at ৳10 each leave 7 in stock and show ৳30 in the waste report', async ({
    ref,
    signIn,
  }) => {
    const w = await setupWorld(ref);
    await buy(w, [{ materialId: w.ids.flour, qty: '10', unitPrice: '50' }]);
    await recipe(w, w.ids.cake, [{ materialId: w.ids.flour, qty: '2' }], '10');
    await produce(w, w.ids.cake, { actualOutput: '10' }); // ৳100 ÷ 10 = ৳10 a cake

    const cook = await signIn('cook');
    await cook.goto('/leftovers/new');
    await cook.getByRole('button', { name: /Sponge cake/ }).click();
    await cook.getByRole('textbox', { name: 'Quantity left', exact: true }).fill('3');
    await cook.getByRole('button', { name: 'Waste', exact: true }).click();
    await cook.getByRole('button', { name: 'Save leftover' }).click();
    await expect(cook).toHaveURL(/\/leftovers\/[0-9a-f-]{36}$/);

    // Under the approval value, so waste leaves finished stock at once.
    const boss = await signIn('boss');
    await boss.goto('/finished-stock');
    await expect(boss.getByRole('row', { name: /Sponge cake/ })).toContainText('7 pc');

    await boss.goto('/reports?report=leftovers');
    const line = boss.getByRole('row', { name: /Sponge cake/ });
    await expect(line).toContainText('Waste');
    await expect(line).toContainText('৳30.00');
  });
});
