import { expect, test } from '@playwright/test';

test('a ticket can be opened and replied to', async ({ page }) => {
	// Unique, because the shared account is used by the other `(app)` suites at the same time.
	const subject = `A model returns 500 ${Math.random().toString(36).slice(2, 8)}`;

	await page.goto('/support');

	await page.getByLabel('Subject').fill(subject);
	await page
		.getByLabel('What is happening?')
		.fill('Every request to the coding model comes back with a 500 after about ten seconds.');
	await page.getByRole('button', { name: 'Send to support' }).click();

	// Opening a ticket lands on its thread, with the first message already in it.
	await expect(page).toHaveURL(/\/support\/[0-9a-f-]{36}$/);
	await expect(page.getByRole('heading', { name: subject })).toBeVisible();
	await expect(page.getByText('comes back with a 500')).toBeVisible();

	const reply = `It happens on the smaller model too ${Math.random().toString(36).slice(2, 8)}`;
	await page.getByLabel('Reply').fill(reply);
	await page.getByRole('button', { name: 'Send reply' }).click();

	// The reply joins the thread without a reload — the form refreshes the query, and the page
	// awaits it reactively. An `{#await}` block here would show the thread as it was.
	await expect(page.getByText(reply)).toBeVisible();

	await page.goto('/support');
	await expect(page.getByRole('link', { name: subject })).toBeVisible();
});
