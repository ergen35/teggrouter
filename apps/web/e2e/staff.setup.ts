import { expect, test as setup, type Page } from '@playwright/test';
import { ensureAccount } from '../scripts/staff-account';
import { requireEnv } from './env';
import { ADMIN_STATE, MODERATOR_STATE, staffAccount } from './shared-account';
import { msUntilNextCode, totp } from './totp';

/**
 * Signs a staff account in and takes it through TOTP enrolment.
 *
 * §6.2 makes enrolment mandatory and `(dash)/+layout.server.ts` redirects to it until it is
 * done, so this is the only way into the admin zone — stubbing it would mean the suite never
 * exercises the guard that protects every balance on the platform. The secret is read off the
 * enrolment page, which is the one moment it is visible, and turned into a code the way an
 * authenticator app would.
 */
async function signInAndEnrol(page: Page, email: string, password: string) {
	await page.goto('/admin/login');
	await page.locator('#email').fill(email);
	await page.locator('#password').fill(password);
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page).toHaveURL(/settings\/security/);

	await page.locator('#password').fill(password);
	await page.getByRole('button', { name: 'Set up' }).click();

	const secretField = page.locator('.manual code');
	await expect(secretField).toBeVisible();
	const secret = (await secretField.innerText()).trim();

	// Never submit a code that is about to roll over: the request would be rejected for timing,
	// and the failure would look exactly like a broken helper.
	if (msUntilNextCode() < 3000) await page.waitForTimeout(msUntilNextCode() + 500);

	await page.locator('#code').fill(totp(secret));
	await page.getByRole('button', { name: 'Turn on' }).click();
	await expect(page.getByText('Two-factor authentication is on')).toBeVisible();
}

for (const role of ['admin', 'moderator'] as const) {
	setup(`register and enrol the ${role}`, async ({ page }) => {
		const account = staffAccount(role);

		await ensureAccount({
			...account,
			databaseUrl: requireEnv('DATABASE_URL'),
			secret: requireEnv('BETTER_AUTH_SECRET'),
			baseURL: process.env.ORIGIN
		});

		await signInAndEnrol(page, account.email, account.password);
		await page.context().storageState({ path: role === 'admin' ? ADMIN_STATE : MODERATOR_STATE });
	});
}
