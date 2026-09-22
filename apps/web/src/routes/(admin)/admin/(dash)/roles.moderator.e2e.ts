import { expect, test } from '@playwright/test';

/**
 * §6.2's two-level guard, checked from the weaker side.
 *
 * These are the assertions that would catch a section losing its guard in a refactor. They run
 * with the moderator's stored session, so a pass means a real signed-in moderator was refused —
 * not that an anonymous request was.
 */
const ADMIN_ONLY = [
	'/admin/users',
	'/admin/payments',
	'/admin/stats',
	'/admin/announcements',
	'/admin/system-messages',
	'/admin/billing'
];

test('a moderator is refused every admin-only section', async ({ page }) => {
	for (const path of ADMIN_ONLY) {
		const response = await page.goto(path);
		// 404, not 403: confirming the section exists tells an attacker where to aim.
		expect(response?.status(), `${path} should not be reachable`).toBe(404);
		await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
	}
});

test('the 404 for /admin/billing never leaks the word a moderator must never read', async ({
	page
}) => {
	await page.goto('/admin/billing');
	// schema/billing.ts: `cauris_per_usd` and `cost_tiers` are read only behind
	// `requireAdminActor()`. A word this specific showing up anywhere on the refusal page,
	// even in a stack trace rendered by mistake, would be the leak this guard exists to stop.
	await expect(page.getByText('cauris', { exact: false })).toHaveCount(0);
});

test('a moderator reaches the queue, the catalogue and their own security page', async ({
	page
}) => {
	for (const [path, heading] of [
		['/admin', 'Overview'],
		['/admin/support', 'Support queue'],
		['/admin/models', 'Models'],
		['/admin/settings/security', 'Security']
	] as const) {
		const response = await page.goto(path);
		expect(response?.status(), path).toBe(200);
		await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
	}
});

test('the sidebar offers a moderator nothing they cannot open', async ({ page }) => {
	await page.goto('/admin');

	const nav = page.getByRole('navigation', { name: 'Admin sections' });
	// Absent, not disabled: a greyed-out row advertises a capability they will never have.
	for (const label of [
		'Users',
		'Payments',
		'Stats',
		'Announcements',
		'System messages',
		'Billing'
	]) {
		await expect(nav.getByRole('link', { name: label })).toHaveCount(0);
	}
	await expect(nav.getByRole('link', { name: 'Support' })).toBeVisible();
	await expect(nav.getByRole('link', { name: 'Models' })).toBeVisible();
});

test('a moderator sees the catalogue without its controls', async ({ page }) => {
	await page.goto('/admin/models');
	await expect(page.getByRole('heading', { name: 'Models' })).toBeVisible();
	// §7.3 gives a moderator read access to the catalogue and nothing more.
	await expect(page.getByRole('button', { name: /Deactivate|Activate/ })).toHaveCount(0);
});

test('the model editor is closed to a moderator', async ({ page }) => {
	await page.goto('/admin/models');
	const firstEdit = page.getByRole('link', { name: /Edit/ }).first();
	if ((await firstEdit.count()) > 0) {
		await expect(firstEdit).toHaveCount(0);
	}
	// Reached by typing the URL rather than by following a link that is not there.
	const response = await page.goto('/admin/models/claude-opus-5/edit');
	expect(response?.status()).toBe(404);
});
