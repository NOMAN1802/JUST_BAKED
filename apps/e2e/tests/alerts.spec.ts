import { db, expect, test } from '../src/fixtures';
import { buy, produce, recipe, setupWorld } from '../src/scenario';

test.describe('stock alerts (SRS 10.1)', () => {
  test('AT-08: one low-stock alert at the limit, not repeated on later use, gone after a purchase', async ({
    ref,
    signIn,
  }) => {
    const w = await setupWorld(ref); // Flour has a 25 kg limit.
    await buy(w, [{ materialId: w.ids.flour, qty: '40', unitPrice: '50' }]);
    await recipe(w, w.ids.cake, [{ materialId: w.ids.flour, qty: '15' }], '40');
    const activeAlerts = () => db().stockAlert.count({ where: { status: 'active' } });

    const store = await signIn('store');
    const alerts = store.getByRole('link', { name: /Flour/ }).filter({ hasText: 'left' });

    // 40 → 25 kg: stock reaches the limit, one alert.
    await produce(w, w.ids.cake, { actualOutput: '40' });
    await store.goto('/');
    await expect(alerts).toHaveCount(1);
    await expect(alerts).toContainText('25 kg left');

    // 25 → 10 kg: still one alert, not a second one.
    await produce(w, w.ids.cake, { actualOutput: '40' });
    await store.reload();
    await expect(alerts).toHaveCount(1);
    await expect(alerts).toContainText('10 kg left');
    expect(await activeAlerts()).toBe(1);

    // A purchase lifts stock above the limit: the alert is resolved.
    await buy(w, [{ materialId: w.ids.flour, qty: '30', unitPrice: '50' }]);
    await store.reload();
    await expect(store.getByRole('heading', { name: 'Low and out of stock' })).toHaveCount(0);
    expect(await activeAlerts()).toBe(0);
  });
});
