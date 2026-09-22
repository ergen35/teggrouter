import { expect, test } from '@playwright/test';

test('the tier grid is visible, sourced from the sale grid rather than written in prose', async ({
	page
}) => {
	await page.goto('/pricing');

	await expect(page.getByRole('heading', { name: 'Pricing' })).toBeVisible();

	const tiers = page.getByRole('table', { name: 'Credit price by tier' });
	await expect(tiers.getByText('3.5 credits')).toBeVisible();
	await expect(tiers.getByText('16 credits')).toBeVisible();
	await expect(tiers.getByText('125 credits')).toBeVisible();

	// A per-token table would announce a proportionality that does not exist under the grid.
	await expect(page.getByText(/per million/i)).toHaveCount(0);
	await expect(page.getByText(/provider reports/i)).toHaveCount(0);
});

test('prices changing, including for credits already held, is stated rather than denied', async ({
	page
}) => {
	await page.goto('/pricing');

	await expect(page.getByText('Can prices change?')).toBeVisible();
	await expect(
		page.getByText('applies to credits you already hold too', { exact: false })
	).toBeVisible();
});
