import { expect, test as setup } from '@playwright/test';
import { STORAGE_STATE, sharedAccount } from './shared-account';

/**
 * Registers the one account the `(app)` suites share, and saves its cookies.
 *
 * Not a convenience. better-auth allows **three sign-ups per ten seconds from one address** —
 * measured against the built server rather than assumed — and every Playwright worker comes
 * from 127.0.0.1. A suite that registers once per test therefore fails on the fourth, and the
 * only fix that does not weaken a real production defence is to stop registering so often.
 */
setup('register the shared account', async ({ page }) => {
	const { name, email, password } = sharedAccount();

	await page.goto('/signup');
	await page.getByRole('textbox', { name: 'Name' }).fill(name);
	await page.getByRole('textbox', { name: 'Email' }).fill(email);
	await page.getByLabel('Password', { exact: true }).fill(password);
	await page.getByRole('button', { name: 'Create account' }).click();

	await expect(page).toHaveURL(/\/dashboard/);
	await page.context().storageState({ path: STORAGE_STATE });
});
