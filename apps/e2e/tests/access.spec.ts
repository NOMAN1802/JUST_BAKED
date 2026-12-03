import { expect, test } from '../src/fixtures';

test.describe('access (SRS 10.1)', () => {
  test('AT-12: kitchen staff cannot open reports; the Admin can', async ({ signIn }) => {
    const cook = await signIn('cook');
    await expect(cook.getByRole('link', { name: 'Reports' })).toHaveCount(0);
    await cook.goto('/reports');
    await expect(cook.getByText('Your role cannot open this screen')).toBeVisible();

    const admin = await signIn('admin');
    await expect(admin.getByRole('link', { name: 'Reports' })).toBeVisible();
    await admin.goto('/reports');
    await expect(admin.getByText('Your role cannot open this screen')).toHaveCount(0);
    await expect(admin.getByRole('navigation', { name: 'Reports' })).toBeVisible();
  });
});
