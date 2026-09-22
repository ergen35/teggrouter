import { expect, test } from '@playwright/test';

test('the family filter narrows the catalogue', async ({ page }) => {
	await page.goto('/models');

	await expect(page.getByRole('link', { name: 'Claude Opus 5' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'GPT-5.6 Terra' })).toBeVisible();

	await page.getByLabel('Filter by family').selectOption('claude');

	await expect(page.getByRole('link', { name: 'Claude Opus 5' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'GPT-5.6 Terra' })).toHaveCount(0);
});

test('a model page bills by tier, and the Integration tab lists every surface it answers on', async ({
	page
}) => {
	await page.goto('/models/claude-opus-5');

	await expect(page.getByRole('heading', { name: 'Claude Opus 5' })).toBeVisible();

	// Pricing tab is the default; the tier table, never a per-token figure.
	await expect(page.getByRole('table', { name: 'Credit price by tier' })).toBeVisible();
	await expect(page.getByText(/per million/i)).toHaveCount(0);

	await page.getByRole('tab', { name: 'Integration' }).click();
	await expect(page.getByText('/v1/chat/completions')).toBeVisible();
	await expect(page.getByText('/v1/responses')).toBeVisible();
	await expect(page.getByText('/v1/messages')).toBeVisible();
	// Claude's own upstream speaks Messages natively (`FAMILY_NATIVE_SURFACE`) — exact, since the
	// lede paragraph above also uses the word "native" in prose.
	await expect(page.getByText('Native', { exact: true })).toBeVisible();

	await page.getByRole('tab', { name: 'Uptime' }).click();
	await expect(page.getByText(/synthetic probe|health check ran/i)).toHaveCount(0);
});
