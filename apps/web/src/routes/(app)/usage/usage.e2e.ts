import { expect, test } from '@playwright/test';

/*
 * The shared e2e account never calls the API — it only exercises the web app — so it has no
 * `usage_events` rows of its own, and the empty state is the state this page is really in.
 */
test('the filters work even with nothing to show', async ({ page }) => {
	await page.goto('/usage');

	await expect(page.getByRole('heading', { name: 'Usage' })).toBeVisible();
	await expect(page.getByText('No requests in this range')).toBeVisible();

	// The range controls are usable with no data: the filter bar is not hidden behind the
	// presence of results, which is the one time a reader most wants to widen the range.
	await page.getByRole('button', { name: '90 days' }).click();
	await expect(page.getByRole('button', { name: '90 days' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await expect(page.getByText('No requests in this range')).toBeVisible();
});
