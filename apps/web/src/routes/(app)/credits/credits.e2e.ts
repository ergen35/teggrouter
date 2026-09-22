import { expect, test } from '@playwright/test';

/*
 * The only suite that moves the shared account's balance, so it is also the only one that may
 * assert an exact figure. A new account showing zero is covered where a new account exists —
 * in `(auth)/auth.e2e.ts`.
 */
test('buying a pack credits the balance and shows up in the history', async ({ page }) => {
	await page.goto('/credits/buy');

	// Without a payment processor the page must say so rather than imply a card was charged.
	await expect(page.getByText('No payment processor is configured')).toBeVisible();
	// The irreversible consequence is stated before the control that commits it.
	await expect(page.getByText('This cannot be undone.')).toBeVisible();

	await page.getByRole('button', { name: /Add credits|Continue to payment/ }).click();

	await expect(page).toHaveURL(/\/credits/);
	await expect(page.getByText('8,000', { exact: true })).toBeVisible();
	await expect(page.getByRole('cell', { name: 'Purchase' })).toBeVisible();
});
