import { expect, test } from '@playwright/test';

/*
 * The premise is in the names: a database with no live `system_messages` row, which is what a
 * fresh environment has and what the suite never creates — no project here can write that table.
 * If a message is live locally these fail, correctly: the banner is then meant to be there.
 */

test('with no system message live, nothing sits above the public page', async ({ page }) => {
	await page.goto('/');

	await expect(page.locator('[data-system-banner]')).toHaveCount(0);

	// The banner is the only `status`/`alert` node the public homepage can produce: the toast
	// region is an empty `role="region"` until a toast fires.
	await expect(page.getByRole('status')).toHaveCount(0);
	await expect(page.getByRole('alert')).toHaveCount(0);

	// Nothing shifts. `banner` here is the ARIA landmark for the site header — no relation to
	// SystemBanner — and `body { margin: 0 }` means it starts at exactly 0 with nothing above it.
	const box = await page.getByRole('banner').boundingBox();
	expect(box?.y).toBe(0);
});

test('the banner lives above every zone, so the auth pages are clear too', async ({ page }) => {
	// `/login` is a different route group with its own shell. The banner is mounted by the root
	// layout, above all of them, so the absence has to hold here as well as on `/`.
	await page.goto('/login');

	await expect(page.locator('[data-system-banner]')).toHaveCount(0);
	await expect(page.getByRole('alert')).toHaveCount(0);
});

test('no promo popup opens over a public page', async ({ page }) => {
	await page.goto('/');

	// PromoPopup opens on a timer after hydration. Outlasting that timer is the only way to
	// assert it does not open; keep this above POPUP_DELAY_MS in PromoPopup.svelte.
	await page.waitForTimeout(2500);

	// Both selectors: `dialog[open]` also catches a popup opened for the wrong reason, and
	// `[data-promo-popup]` catches one rendered at all.
	await expect(page.locator('[data-promo-popup]')).toHaveCount(0);
	await expect(page.locator('dialog[open]')).toHaveCount(0);
});
