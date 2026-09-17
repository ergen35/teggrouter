import { expect, test } from '@playwright/test';

/*
 * Signed in through the `user` project's stored session — no registration here. The account
 * is shared with the other `(app)` suites and they run in parallel, so every test names its
 * own key and asserts only on that name.
 */
test('a key is shown once, then only by its prefix, and revoking says what it costs', async ({
	page
}) => {
	const name = `Laptop ${Math.random().toString(36).slice(2, 8)}`;

	await page.goto('/api-keys');

	// Without a gateway the page must say the key authenticates against nothing.
	await expect(page.getByText('No gateway is configured')).toBeVisible();

	await page.getByLabel('Name').fill(name);
	await page.getByRole('button', { name: 'Create key' }).click();

	// The secret, exactly once, with the consequence of losing it stated beside it.
	await expect(page.getByText('This is the only time the key is shown')).toBeVisible();
	const secret = await page.locator('pre code').innerText();
	expect(secret).toMatch(/^sk-local-/);

	await expect(page.getByRole('cell', { name, exact: true })).toBeVisible();

	// A reload loses the secret and keeps the row: the prefix is all that was stored.
	await page.reload();
	await expect(page.getByText('This is the only time the key is shown')).toBeHidden();
	await expect(page.getByRole('cell', { name: secret.slice(0, 12), exact: false })).toBeVisible();

	/*
	 * Anchored on the key prefix, not on the name: revoking adds a "Revoked" badge to the name
	 * cell, so a locator matching that cell exactly stops matching the row it was meant to
	 * follow. The prefix is the one thing in the row that never changes.
	 */
	const row = page
		.getByRole('row')
		.filter({ has: page.getByRole('cell', { name: secret.slice(0, 12), exact: false }) });

	await page.getByRole('button', { name: `Revoke ${name}` }).click();
	await expect(page.getByText('stops working the moment you confirm')).toBeVisible();
	await page.getByRole('button', { name: 'Revoke key' }).click();

	// The row stays and loses its action: revocation is a record, not a deletion.
	await expect(row.getByText('Revoked')).toBeVisible();
	await expect(page.getByRole('button', { name: `Revoke ${name}` })).toBeHidden();
});
