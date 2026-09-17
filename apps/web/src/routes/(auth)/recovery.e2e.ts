import { expect, test } from '@playwright/test';

/*
 * `/request-password-reset` is rate limited to three calls per sixty seconds per IP, and the
 * whole suite comes from 127.0.0.1 — so exactly one test in this file submits that form, and
 * the rest assert against states reachable from the URL alone.
 *
 * Nothing here signs up. Sign-up is three per ten seconds from the same address and
 * `auth.setup.ts` plus `auth.e2e.ts` already spend that budget.
 *
 * The happy path — request a link, read it out of the local mailbox, set a password, sign in —
 * is therefore NOT covered. It needs an account, the `anon` project has no session and may not
 * create one, and giving `anon` a `setup` dependency means editing `playwright.config.ts`.
 * The gap is real and named rather than papered over with a test that proves less than it looks.
 */

test('a reset request for an address with no account gives away nothing about it', async ({
	page
}) => {
	await page.goto('/forgot-password');
	// Nothing is actually sent on this deployment, and the page has to admit it.
	await expect(page.getByText('No mail provider is configured')).toBeVisible();

	await page
		.getByRole('textbox', { name: 'Email' })
		.fill(`no-such-user-${Math.random().toString(36).slice(2, 10)}@example.test`);
	await page.getByRole('button', { name: 'Send the reset link' }).click();

	await expect(
		page.getByText('If that address has an account, a reset link is on its way.')
	).toBeVisible();
	// The form is gone, so there is nothing left on screen that could have answered differently.
	await expect(page.getByRole('button', { name: 'Send the reset link' })).toBeHidden();
	await expect(page.getByRole('alert')).toHaveCount(0);
	// Any of these words on this page would be the oracle the flow exists to avoid.
	await expect(
		page.getByText(/no account|not found|unknown address|does not exist|never signed up/i)
	).toHaveCount(0);

	// Asserted here rather than in its own test because going back costs no second submit, and
	// the budget for this form is three a minute for the whole suite. The button that is clicked
	// is destroyed by the click, so without the handler focus lands on <body> and a keyboard user
	// is returned to the top of the document with nothing to say the form came back.
	await page.getByRole('button', { name: 'Use a different address' }).click();
	await expect(page.getByRole('textbox', { name: 'Email' })).toBeFocused();
});

test('/signup admits that the confirmation mail goes to a file', async ({ page }) => {
	await page.goto('/signup');
	// `emailVerification.sendOnSignUp` makes the sentence above the button a promise, and this is
	// the one page every new account passes through. If the notice is missing, someone who just
	// signed up waits for a link nobody sent.
	await expect(page.getByText('We email a link to confirm this address')).toBeVisible();
	await expect(page.getByText('No mail provider is configured')).toBeVisible();
});

test('/verify-email?checked=1 claims no more than it can check', async ({ page }) => {
	// `?checked=1` is our own callbackURL and nothing else: no token was validated and there is
	// no session to read `emailVerified` from. Anyone can type this URL, so the page must not
	// answer it with a confirmation.
	await page.goto('/verify-email?checked=1');
	await expect(
		page.getByRole('heading', { name: 'That confirmation link has been processed' })
	).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Your email address is confirmed' })).toHaveCount(
		0
	);
	await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
});

test('the sign-in form offers the way back in', async ({ page }) => {
	await page.goto('/login');
	await page.getByRole('link', { name: 'Forgot your password?' }).click();
	await expect(page).toHaveURL(/\/forgot-password/);
	await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
});

test('a spent reset link says so and points at a new one', async ({ page }) => {
	// A link with no token at all and one better-auth already refused are the same dead end:
	// it answers `?error=INVALID_TOKEN` for missing, unknown and expired alike.
	for (const path of ['/reset-password', '/reset-password?error=INVALID_TOKEN']) {
		await page.goto(path);
		await expect(
			page.getByRole('heading', { name: 'That reset link no longer works' })
		).toBeVisible();
		await expect(page.getByRole('link', { name: 'Request a new link' })).toHaveAttribute(
			'href',
			'/forgot-password'
		);
	}
});

test('/verify-email offers nothing to a visitor who is not signed in', async ({ page }) => {
	await page.goto('/verify-email');
	await expect(page.getByText('Sign in first')).toBeVisible();
	// No field and no button: either one would let anyone have us mail a stranger's address.
	await expect(page.getByRole('button', { name: 'Send a new link' })).toHaveCount(0);
	await expect(page.getByRole('textbox')).toHaveCount(0);
});
