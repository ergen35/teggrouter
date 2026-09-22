import { expect, test } from '@playwright/test';

/**
 * The one screen that reads `cauris_per_usd` and `cost_tiers` at all (schema/billing.ts).
 * Every note this suite writes is prefixed `e2e-`, and `e2e/teardown.ts` deletes rows matching
 * that prefix after the run — `billing_pricing` is append-only, so a test run that did not clean
 * up after itself would leave junk in the pricing history every admin after it has to read past.
 */

test('the grid in force is visible, with the initial tiers', async ({ page }) => {
	await page.goto('/admin/billing');
	await expect(page.getByRole('heading', { name: 'Billing' })).toBeVisible();

	// Scoped to the table, not the section: the applied-on paragraph right above it quotes the
	// seed note verbatim, which happens to contain "125 credits" too.
	const tiers = page.locator('.in-force').getByRole('table', { name: 'Tiers' });
	await expect(tiers.getByText('3.5 credits')).toBeVisible();
	await expect(tiers.getByText('16 credits')).toBeVisible();
	await expect(tiers.getByText('125 credits')).toBeVisible();
});

test('the draft preview recalculates on every keystroke, without submitting', async ({ page }) => {
	await page.goto('/admin/billing');

	await expect(page.locator('.editor').getByText('3.5 credits').first()).toBeVisible();

	// The first sale tier's credits field, in the draft editor — its id carries a counter shared
	// with the cost rows seeded before it, so it is found by prefix rather than guessed.
	const firstCredits = page.locator('input[id^="sale-credits-"]').first();
	await firstCredits.fill('9');

	// Nothing was submitted, so this is the live client-side `evaluate()` re-running — no
	// network round trip, no reload.
	await expect(page.locator('.editor').getByText('9 credits')).toBeVisible();
});

test('the recommend button fills sale tiers from the live cost grid, not the server default', async ({
	page
}) => {
	await page.goto('/admin/billing');

	// Doubling the first tier's provider cost before recommending proves the button reads the
	// field the admin just typed into, not the value the page was rendered with.
	await page.locator('input[id^="cost-cauris-"]').first().fill('5.4');
	await page.getByRole('button', { name: 'Recommend sale grid' }).click();

	await expect(page.locator('input[id^="sale-credits-"]').first()).not.toHaveValue('3.5');
});

test('a sale tier that no longer matches a provider boundary is refused, naming the boundary', async ({
	page
}) => {
	await page.goto('/admin/billing');

	const firstSaleUpTo = page.locator('input[id^="sale-upto-"]').first();
	await firstSaleUpTo.fill('20000');

	await expect(page.getByText(/10,000/).first()).toBeVisible();
});

test('the wrong confirm phrase is refused before anything is written', async ({ page }) => {
	await page.goto('/admin/billing');

	await page.getByLabel('Note').fill('e2e- this must never be written');
	await page.getByLabel(/Type/).fill('reprice every balance please');
	await page.getByRole('button', { name: 'Apply grid' }).click();

	await expect(page.getByRole('alert').getByText(/type.*exactly/i)).toBeVisible();
	// Nothing was written: the history section only ever appears once a version besides the
	// seed exists, and this run has not applied one yet.
	await expect(page.locator('.history')).toHaveCount(0);
});

test('applying a grid with the right phrase records it, notifies, and grows the history', async ({
	page
}) => {
	await page.goto('/admin/billing');

	const note = `e2e-${Math.random().toString(36).slice(2, 8)} — no real change, just a note.`;
	await page.getByLabel('Note').fill(note);
	await page.getByLabel(/Type/).fill('reprice every balance');
	await page.getByRole('button', { name: 'Apply grid' }).click();

	await expect(page.getByRole('status')).toContainText('Applied.');
	// The new note became the grid in force; the version it replaced is now history — not the
	// other way round.
	await expect(page.locator('.in-force')).toContainText(note);
	await expect(page.locator('.history')).toBeVisible();
	await expect(page.locator('.history').getByText(/Initial grid/)).toBeVisible();
});

test('applying a grid whose sale tiers actually changed notifies every account', async ({
	page
}) => {
	await page.goto('/admin/billing');

	// A real price change this time, not a re-save of the same numbers — this is what the
	// "no grandfathering" notice (§5, §7.1) is owed for.
	await page.locator('input[id^="sale-credits-"]').nth(1).fill('17');

	const note = `e2e-${Math.random().toString(36).slice(2, 8)} — sale tier actually changed.`;
	await page.getByLabel('Note').fill(note);
	await page.getByLabel(/Type/).fill('reprice every balance');
	await page.getByRole('button', { name: 'Apply grid' }).click();

	await expect(page.getByRole('status')).toContainText('Every account has been notified.');
});
