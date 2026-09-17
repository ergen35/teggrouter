import { expect, test, type Page } from '@playwright/test';
import { ensureAccount } from '../../../../../scripts/staff-account';
import { requireEnv } from '../../../../../e2e/env';
import { adminTargetAccount } from '../../../../../e2e/shared-account';

/**
 * The money path, from the admin side.
 *
 * An adjustment moves a real balance and writes a row somebody may have to reconcile later, so
 * this walks the whole thing rather than asserting on the form alone.
 *
 * It acts on its own account, created in-process. The shared account would have been simpler and
 * wrong: the `user` project's credits test asserts that balance exactly, the two projects run
 * concurrently, and whichever arrived second would fail.
 */
const target = adminTargetAccount();

test.beforeAll(async () => {
	await ensureAccount({
		...target,
		databaseUrl: requireEnv('DATABASE_URL'),
		secret: requireEnv('BETTER_AUTH_SECRET'),
		baseURL: process.env.ORIGIN
	});
});

/** The link in a row is the account's name, so the row is found by the email beside it. */
async function openTarget(page: Page) {
	await page.goto('/admin/users');
	await page.getByLabel('Search').fill(target.email);

	const row = page.getByRole('row').filter({ hasText: target.email });
	await expect(row).toHaveCount(1);
	await row.getByRole('link').first().click();

	await expect(page).toHaveURL(/\/admin\/users\/[^/]+$/);
	await expect(page.getByText(target.email).first()).toBeVisible();
}

test('an adjustment moves the balance and records why', async ({ page }) => {
	await openTarget(page);

	const reason = `Goodwill after a failed request ${Math.random().toString(36).slice(2, 8)}`;

	await page.getByLabel('Amount').fill('125');
	await page.getByRole('radio', { name: 'Gift' }).check();
	await page.getByLabel('Reason').fill(reason);
	await page.getByRole('button', { name: 'Write the adjustment' }).click();

	// The confirmation names the movement, the label and the resulting balance — the figure an
	// admin would quote back to the customer.
	await expect(page.getByRole('status')).toContainText('+125');
	await expect(page.getByRole('status')).toContainText('125 credits');

	// The reason is mandatory precisely so it can be read back later. It lives under its own tab.
	await page.getByRole('tab', { name: 'Adjustments' }).click();
	await expect(page.getByText(reason)).toBeVisible();
});

test('an adjustment that would overdraw the account is refused, not clamped', async ({ page }) => {
	await openTarget(page);

	await page.getByLabel('Amount').fill('-999999');
	await page.getByRole('radio', { name: 'Correction' }).check();
	await page.getByLabel('Reason').fill('Deliberately larger than the balance.');
	await page.getByRole('button', { name: 'Write the adjustment' }).click();

	// Silently clamping to zero would write a row whose amount is not the amount it states.
	await expect(page.getByText(/below zero|not enough|would take|only .* credits/i)).toBeVisible();
});

test('a reason is required before anything is written', async ({ page }) => {
	await openTarget(page);

	await page.getByLabel('Amount').fill('10');
	await page.getByRole('radio', { name: 'Gift' }).check();
	await page.getByRole('button', { name: 'Write the adjustment' }).click();

	// §5 makes the reason mandatory so an adjustment can be explained months later. The field is
	// marked invalid and the form says why — a validation error nobody renders is a button that
	// does nothing.
	await expect(page.getByLabel('Reason')).toHaveAttribute('aria-invalid', 'true');
	await expect(page.getByRole('alert')).toBeVisible();
});
