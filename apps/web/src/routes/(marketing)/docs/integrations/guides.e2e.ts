import { expect, test } from '@playwright/test';

test('the Codex guide names wire_api explicitly and never shows the old key placeholder', async ({
	page
}) => {
	await page.goto('/docs/integrations/codex');

	await expect(page.getByRole('heading', { name: 'Codex', exact: true })).toBeVisible();
	await expect(page.getByText('wire_api = "responses"')).toBeVisible();
	await expect(page.getByText('sk-tgr_your_key_here')).toBeVisible();

	// The measured key format is `sk-tgr_…`; the bare `tgr_` prefix never authenticated anything.
	await expect(page.getByText('"tgr_your_key_here"', { exact: true })).toHaveCount(0);
});
