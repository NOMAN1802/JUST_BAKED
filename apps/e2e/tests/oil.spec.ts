import type { Page } from '@playwright/test';
import { expect, stat, test } from '../src/fixtures';
import { buy, openOilBatch, produce, recipe, setupWorld, type World } from '../src/scenario';

/**
 * A 10 kg oil batch at ৳200/kg; fast food (5 kg made) and lunch (15 kg made) are fried in it.
 * Returns the batch and the two productions.
 */
const fryInOneBatch = async (w: World) => {
  await buy(w, [{ materialId: w.ids.oil, qty: '20', unitPrice: '200' }]);
  await buy(w, [{ materialId: w.ids.flour, qty: '100', unitPrice: '50' }]);
  const fried = [
    { materialId: w.ids.flour, qty: '1' },
    { materialId: w.ids.oil, qty: '0.1', fromOilBatch: true },
  ];
  await recipe(w, w.ids.fast, fried, '1');
  await recipe(w, w.ids.lunch, fried, '1');
  const batch = await openOilBatch(w, '10');
  const fast = await produce(w, w.ids.fast, {
    batches: '5',
    actualOutput: '5',
    oilBatchId: batch.id,
  });
  const lunch = await produce(w, w.ids.lunch, {
    batches: '15',
    actualOutput: '15',
    oilBatchId: batch.id,
  });
  return { batch, fast, lunch };
};

/** Opens the close dialog: 2 kg left in the pan, carried into a new batch. */
const startClose = async (cook: Page, batchId: string) => {
  await cook.goto(`/oil-batches/${batchId}`);
  await cook.getByRole('button', { name: 'Close batch' }).click();
  const dialog = cook.getByRole('dialog', { name: /^Close / });
  await dialog.getByRole('textbox', { name: 'Oil left in the pan', exact: true }).fill('2');
  await dialog.getByRole('button', { name: 'Carry into a new batch' }).click();
  return dialog;
};

test.describe('oil batches (SRS 10.1)', () => {
  test('AT-05: by amount made → net ৳1,600; fast food ৳400, lunch ৳1,200; new batch 2 kg at ৳200/kg', async ({
    ref,
    signIn,
  }) => {
    const w = await setupWorld(ref);
    const { batch } = await fryInOneBatch(w);

    const cook = await signIn('cook');
    const dialog = await startClose(cook, batch.id);
    await dialog.getByRole('button', { name: 'By amount of food made' }).click();
    await dialog.getByRole('button', { name: 'Close and share the cost' }).click();

    await expect(stat(cook, 'Shared out')).toHaveText('৳1,600.00');
    await expect(cook.getByRole('row', { name: /Fast food/ })).toContainText('৳400.00');
    await expect(cook.getByRole('row', { name: /Lunch/ })).toContainText('৳1,200.00');

    // The 2 kg left start the next batch at the same ৳200/kg.
    await cook.locator('p', { hasText: 'Carried into' }).getByRole('link').click();
    await expect(stat(cook, 'Oil issued')).toHaveText('2 kg');
    await expect(stat(cook, 'Cost per unit')).toHaveText('৳200/kg');
  });

  test('AT-06: staff estimate 30% / 70% → fast food ৳480, lunch ৳1,120', async ({
    ref,
    signIn,
  }) => {
    const w = await setupWorld(ref);
    const { batch, fast, lunch } = await fryInOneBatch(w);

    const cook = await signIn('cook');
    const dialog = await startClose(cook, batch.id);
    await dialog.getByRole('button', { name: 'By staff estimate (%)' }).click();
    await dialog.getByLabel(`Share for ${fast.number}`).fill('30');
    await dialog.getByLabel(`Share for ${lunch.number}`).fill('70');
    await expect(dialog.getByText('Total 100%')).toBeVisible();
    await dialog.getByRole('button', { name: 'Close and share the cost' }).click();

    await expect(stat(cook, 'Shared out')).toHaveText('৳1,600.00');
    await expect(cook.getByRole('row', { name: /Fast food/ })).toContainText('৳480.00');
    await expect(cook.getByRole('row', { name: /Lunch/ })).toContainText('৳1,120.00');
  });
});
