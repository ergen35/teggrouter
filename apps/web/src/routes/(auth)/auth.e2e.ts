import { expect, test } from '@playwright/test';

/** A fresh address per run, so the suite can be re-run without cleaning the database. */
const address = () => `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;

/**
 * The only registration in the suite besides the setup project's, and it carries every
 * empty-state assertion with it.
 *
 * Sign-up is rate limited to three attempts per ten seconds per address, and the whole suite
 * comes from 127.0.0.1 — so a brand-new account is a scarce resource. It is also the only
 * place these four screens can be seen empty, which for a product with no users yet is the
 * state every one of them will actually be in.
 */
test('a new account lands in the app and every screen is honestly empty', async ({ page }) => {
	await page.goto('/signup');

	await page.getByRole('textbox', { name: 'Name' }).fill('End To End');
	await page.getByRole('textbox', { name: 'Email' }).fill(address());
	await page.getByLabel('Password', { exact: true }).fill('An-Adequate-Passw0rd');
	await page.getByRole('button', { name: 'Create account' }).click();

	await expect(page).toHaveURL(/\/dashboard/);
	await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

	await page.goto('/credits');
	await expect(page.getByText('0', { exact: true })).toBeVisible();
	// No purchase yet means no threshold to measure against, so no alert is owed.
	await expect(page.getByText('No top-up yet')).toBeVisible();

	await page.goto('/api-keys');
	await expect(page.getByText('You have no keys yet')).toBeVisible();

	await page.goto('/support');
	await expect(page.getByText('No tickets yet')).toBeVisible();

	await page.goto('/usage');
	await expect(page.getByText('No requests in this range')).toBeVisible();
});

test('marketing consent is off unless it is given', async ({ page }) => {
	await page.goto('/signup');
	// GDPR: consent is given, never assumed. A pre-ticked box is not consent.
	await expect(page.getByRole('checkbox')).not.toBeChecked();
});

test('signing in with credentials that do not exist says nothing useful to an attacker', async ({
	page
}) => {
	await page.goto('/login');

	await page.getByRole('textbox', { name: 'Email' }).fill('nobody@example.test');
	await page.getByLabel('Password', { exact: true }).fill('Not-The-Right-Passw0rd');
	await page.getByRole('button', { name: 'Sign in' }).click();

	const alert = page.getByRole('alert');
	await expect(alert).toBeVisible();
	// Neither "no such account" nor "wrong password": either one enumerates users.
	await expect(alert).toHaveText('Those credentials were not accepted.');
});

test('the two auth pages link to each other', async ({ page }) => {
	await page.goto('/login');
	await page.getByRole('link', { name: 'Create an account' }).click();
	await expect(page).toHaveURL(/\/signup/);

	await page.getByRole('link', { name: 'Sign in' }).first().click();
	await expect(page).toHaveURL(/\/login/);
});
