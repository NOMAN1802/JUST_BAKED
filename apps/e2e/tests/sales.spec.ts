import type { Page } from '@playwright/test';
import { expect, stat, test } from '../src/fixtures';
import { dmy, setupWorld, today } from '../src/scenario';

const HEADER =
  'sale_date,sale_time,receipt_no,line_no,item_code,item_name,quantity,unit_price,discount,net_amount,outlet';

const csv = (rows: string[]) => ({
  name: 'sales.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from([HEADER, ...rows].join('\n') + '\n'),
});

/** Chooses the file on the import screen and waits for the preview. */
const preview = async (page: Page, file: ReturnType<typeof csv>) => {
  await page.goto('/sales/import');
  await page.locator('input[type=file]').setInputFiles(file);
  await expect(page.getByText(/will be saved/)).toBeVisible();
};

test.describe('sales import (SRS 10.1)', () => {
  test('AT-09: importing the same file twice saves its lines once', async ({ ref, signIn }) => {
    await setupWorld(ref);
    const d = dmy(today());
    const file = csv([
      `${d},13:45,R-10234,1,CB-01,Chicken Burger,2,180,0,360,Main`,
      `${d},13:52,R-10235,1,CB-01,Chicken Burger,1,180,0,180,Main`,
    ]);

    const admin = await signIn('admin');
    await preview(admin, file);
    await expect(admin.getByText('2 lines will be saved')).toBeVisible();
    await admin.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(admin).toHaveURL(/\/sales\/runs\/[0-9a-f-]{36}$/);
    await expect(stat(admin, 'Imported')).toHaveText('2');

    // The same file again: every line is already there, so nothing can be imported.
    await preview(admin, file);
    await expect(admin.getByText('0 lines will be saved')).toBeVisible();
    await expect(admin.getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
  });

  test('AT-10: an unknown item waits for mapping and is imported once mapped', async ({
    ref,
    signIn,
  }) => {
    await setupWorld(ref);
    const d = dmy(today());
    const file = csv([
      `${d},13:45,R-10234,1,CB-01,Chicken Burger,2,180,0,360,Main`,
      `${d},14:05,R-10236,1,SC-99,Sponge slice,3,120,0,360,Main`,
    ]);

    const admin = await signIn('admin');
    await preview(admin, file);
    await expect(admin.getByText('2 lines will be saved (1 wait for mapping)')).toBeVisible();
    await admin.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(stat(admin, 'Imported')).toHaveText('1');
    await expect(stat(admin, 'Need mapping')).toHaveText('1');

    await admin.goto('/sales/mapping');
    await admin.getByLabel('Food item for SC-99').selectOption({ label: 'CAKE · Sponge cake' });
    await admin.getByRole('button', { name: 'Map', exact: true }).click();
    await expect(admin.getByText('Mapped; 1 line imported')).toBeVisible();
    await expect(admin.getByLabel('Food item for SC-99')).toHaveCount(0);
  });
});
