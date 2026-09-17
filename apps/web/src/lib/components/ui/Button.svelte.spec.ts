import { createRawSnippet } from 'svelte';
import { expect, test } from 'vitest';
import { page } from '@vitest/browser/context';
import { render } from 'vitest-browser-svelte';
import Button from './Button.svelte';

const label = (text: string) => createRawSnippet(() => ({ render: () => `<span>${text}</span>` }));

test('renders as a button with its label as the accessible name', async () => {
	render(Button, { variant: 'primary', children: label('Buy credits') });
	await expect.element(page.getByRole('button', { name: 'Buy credits' })).toBeVisible();
});

test('a loading button is not clickable', async () => {
	// Leaving it enabled while in flight is how a purchase gets submitted twice.
	render(Button, { loading: true, children: label('Creating key') });
	const button = page.getByRole('button', { name: 'Creating key' });
	await expect.element(button).toBeDisabled();
	await expect.element(button).toHaveAttribute('aria-busy', 'true');
});

test('renders a link when given an href', async () => {
	render(Button, { href: '/models', children: label('Browse models') });
	await expect
		.element(page.getByRole('link', { name: 'Browse models' }))
		.toHaveAttribute('href', '/models');
});
