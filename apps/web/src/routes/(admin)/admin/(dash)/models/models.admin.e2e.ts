import { expect, test } from '@playwright/test';

/**
 * Covers what Étape 5 added to the admin catalogue: the `is_available` toggle (distinct from
 * `is_active`, §7.3) and the family/API-surfaces editor. Both tests round-trip back to the seed
 * state — `claude-opus-5` is shared with every other project's fixtures (`roles.moderator.e2e.ts`
 * opens its editor directly), so a test that left it marked down or missing a surface would break
 * whichever suite ran after it.
 */

test('marking a model down shows an Unavailable badge on the admin and public catalogues, and marking it up clears it', async ({
	page
}) => {
	await page.goto('/admin/models');

	const row = page.getByRole('row', { name: /Claude Opus 5/ });
	await row.getByRole('button', { name: 'Mark down Claude Opus 5' }).click();

	await expect(row.getByText('Unavailable')).toBeVisible();

	await page.goto('/models');
	const publicRow = page.getByRole('row', { name: /Claude Opus 5/ });
	await expect(publicRow.getByText('Unavailable')).toBeVisible();

	await page.goto('/models/claude-opus-5');
	await expect(page.getByText('Unavailable')).toBeVisible();
	await expect(page.getByText('Marked down by staff')).toBeVisible();

	// Restore the seed state before the next test — or the next project — reads this model.
	await page.goto('/admin/models');
	const restoredRow = page.getByRole('row', { name: /Claude Opus 5/ });
	await restoredRow.getByRole('button', { name: 'Mark up Claude Opus 5' }).click();
	await expect(restoredRow.getByText('Unavailable')).toHaveCount(0);
});

test('the family and surfaces editor pre-fills from the stored model, and a surface change persists', async ({
	page
}) => {
	await page.goto('/admin/models/claude-opus-5/edit');

	// Pre-fill, not just submission: this is the one place the whole page relies on a plain
	// `checked` attribute rather than `.as(...)` alone to reflect existing data (radio and
	// checkbox inputs cannot carry a default the way a text field's second argument does).
	await expect(page.getByRole('radio', { name: 'Claude', exact: true })).toBeChecked();
	const chatCompletions = page.getByRole('checkbox', { name: 'Chat Completions' });
	const messages = page.getByRole('checkbox', { name: 'Messages' });
	await expect(chatCompletions).toBeChecked();
	await expect(messages).toBeChecked();

	// Uncheck one surface, save, confirm it actually left the public Integration tab — then put
	// it back, so the seed model ends the test exactly as it started.
	await chatCompletions.uncheck();
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByRole('status').getByText('Saved.')).toBeVisible();

	await page.goto('/models/claude-opus-5');
	await page.getByRole('tab', { name: 'Integration' }).click();
	await expect(page.getByText('/v1/chat/completions')).toHaveCount(0);
	await expect(page.getByText('/v1/messages')).toBeVisible();

	await page.goto('/admin/models/claude-opus-5/edit');
	await page.getByRole('checkbox', { name: 'Chat Completions' }).check();
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByRole('status').getByText('Saved.')).toBeVisible();

	await page.goto('/models/claude-opus-5');
	await page.getByRole('tab', { name: 'Integration' }).click();
	await expect(page.getByText('/v1/chat/completions')).toBeVisible();
});
