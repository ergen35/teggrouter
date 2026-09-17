import { expect, test } from '@playwright/test';

test('the homepage states the offer, the billing model and the three packs', async ({ page }) => {
	await page.goto('/');

	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'Affordable access to the models you already use'
	);

	// Three blocks and no fourth: statement, how billing works, the packs.
	await expect(page.getByRole('heading', { name: 'You pay in credits' })).toBeVisible();
	await expect(page.getByRole('listitem').filter({ hasText: 'credits' })).toHaveCount(3);

	// The refund position is stated where the decision is made, not only in the footer.
	await expect(page.getByText('Credits are non-refundable')).toBeVisible();
});

test('signed-out visitors are offered sign-in, and the app area is closed to them', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();

	await page.goto('/dashboard');
	await expect(page).toHaveURL(/\/login\?next=/);
});

test('the admin area does not admit that it exists to a signed-out visitor', async ({ page }) => {
	// A redirect to the staff sign-in is fine; a 403 that confirms the path would not be.
	const response = await page.goto('/admin');
	expect(response?.status()).toBeLessThan(400);
	await expect(page).toHaveURL(/\/admin\/login/);
});
