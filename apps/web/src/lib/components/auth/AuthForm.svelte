<script lang="ts">
	import { goto } from '$app/navigation';
	import Button from '#lib/components/ui/Button.svelte';
	import Logo from '#lib/components/layout/Logo.svelte';
	import { authClient } from '#lib/auth-client';
	import { MIN_PASSWORD_LENGTH } from '#lib/config/auth';

	type Props = {
		mode: 'signin' | 'signup';
		googleEnabled: boolean;
		/**
		 * `EmailDriver['name']`, spelled out rather than imported: the type lives beside the
		 * driver in `lib/server/email`, and a component has no business reaching in there even
		 * for a type. Only the sign-up branch reads it, but both modes require it so that a page
		 * rendering this form cannot quietly stop carrying the admission.
		 */
		mailDriver: 'resend' | 'local';
		next: string;
	};

	let { mode, googleEnabled, mailDriver, next }: Props = $props();

	let name = $state('');
	let email = $state('');
	let password = $state('');
	/** Unticked by default and worded as a choice: consent has to be given, not withdrawn. */
	let marketingOptIn = $state(false);
	let pending = $state<'credentials' | 'google' | null>(null);
	let failure = $state<string | null>(null);

	const MIN_PASSWORD = MIN_PASSWORD_LENGTH;

	/**
	 * better-auth returns machine codes; these are the ones a person can act on. Sign-in
	 * failures stay deliberately vague — naming which half of the guess was wrong hands an
	 * attacker a way to enumerate accounts.
	 */
	function explain(error: { code?: string; status?: number }): string {
		/*
		 * A rate limit is not a wrong answer, and must not read like one. better-auth allows
		 * three attempts per ten seconds per address and returns 429 with no `code`, so without
		 * this branch someone who typed their password correctly is told their credentials were
		 * rejected — and the obvious response, trying again immediately, keeps them locked out.
		 * Saying "too many attempts" leaks nothing about whether the account exists.
		 */
		if (error.status === 429) {
			return 'Too many attempts from this connection. Wait about a minute and try again.';
		}

		switch (error.code) {
			case 'USER_ALREADY_EXISTS':
				return 'An account already uses that address. Sign in instead.';
			case 'PASSWORD_TOO_SHORT':
				return `Passwords need at least ${MIN_PASSWORD} characters.`;
			case 'INVALID_EMAIL':
				return 'That does not look like an email address.';
			default:
				return mode === 'signup'
					? 'The account could not be created. Try again.'
					: 'Those credentials were not accepted.';
		}
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		pending = 'credentials';
		failure = null;

		const { error } =
			mode === 'signup'
				? await authClient.signUp.email({
						name,
						email,
						password,
						marketingOptIn,
						// Without this better-auth points the confirmation link at `/`, which tells a new
						// user nothing about what just happened. `?checked=1` survives the failure path
						// too: better-auth appends `&error=` when the callbackURL already carries a query.
						callbackURL: '/verify-email?checked=1'
					})
				: await authClient.signIn.email({ email, password });

		if (error) {
			failure = explain(error);
			pending = null;
			return;
		}

		await goto(next);
	}

	async function withGoogle() {
		pending = 'google';
		failure = null;
		const { error } = await authClient.signIn.social({ provider: 'google', callbackURL: next });
		if (error) {
			failure = 'Google sign-in could not be started. Try again.';
			pending = null;
		}
	}
</script>

<main>
	<div class="panel">
		<Logo />
		<h1>{mode === 'signup' ? 'Create an account' : 'Sign in'}</h1>

		<form onsubmit={submit}>
			{#if mode === 'signup'}
				<label for="name">Name</label>
				<input id="name" autocomplete="name" bind:value={name} required />
			{/if}

			<label for="email">Email</label>
			<input id="email" type="email" autocomplete="email" bind:value={email} required />

			<label for="password">Password</label>
			<input
				id="password"
				type="password"
				autocomplete={mode === 'signup' ? 'new-password' : 'current-password'}
				minlength={mode === 'signup' ? MIN_PASSWORD : undefined}
				bind:value={password}
				required
				aria-describedby={mode === 'signup' ? 'password-rule' : undefined}
			/>
			{#if mode === 'signup'}
				<p id="password-rule" class="rule">At least {MIN_PASSWORD} characters.</p>
			{/if}

			<!-- The only entry point the reset flow has. A recovery route nobody can find is not
			     a recovery route. -->
			{#if mode === 'signin'}
				<p class="forgot"><a href="/forgot-password">Forgot your password?</a></p>
			{/if}

			{#if mode === 'signup'}
				<label class="consent">
					<input type="checkbox" bind:checked={marketingOptIn} />
					<span>
						Email me occasionally about new models and changes to pricing. Nothing else, and you can
						turn this off at any time in settings.
					</span>
				</label>
			{/if}

			<!-- Said before it happens, and said as a fact rather than a demand: verification is
			     not required to sign in, and this page must not imply that it is. -->
			{#if mode === 'signup'}
				<p class="rule">
					We email a link to confirm this address. Balance warnings and purchase receipts go to it,
					so an address that is not yours means someone else gets them.
				</p>

				<!-- The sentence above is a promise, and `emailVerification.sendOnSignUp` is what makes
				     it one. With no mail provider that promise is false, and this is the single page
				     every new account passes through — so the admission matters more here than on the
				     three recovery screens that already carry it. Never the file's path: it holds a
				     live confirmation token. -->
				{#if mailDriver === 'local'}
					<p class="sandbox" role="status">
						No mail provider is configured on this deployment. The confirmation message is written
						to a file on the server instead of being sent, and the server log names the file.
						Nothing will arrive in an inbox. Confirming is not required to sign in.
					</p>
				{/if}
			{/if}

			<Button variant="primary" type="submit" loading={pending === 'credentials'}>
				{mode === 'signup' ? 'Create account' : 'Sign in'}
			</Button>
		</form>

		{#if googleEnabled}
			<div class="or"><span>or</span></div>
			<Button loading={pending === 'google'} onclick={withGoogle}>Continue with Google</Button>
		{/if}

		{#if failure}
			<p class="failure" role="alert">{failure}</p>
		{/if}

		<p class="switch">
			{#if mode === 'signup'}
				Already have an account? <a href="/login">Sign in</a>
			{:else}
				New here? <a href="/signup">Create an account</a>
			{/if}
		</p>

		<p class="staff">Staff sign in at <a href="/admin/login">/admin/login</a>.</p>
	</div>
</main>

<style>
	main {
		display: grid;
		place-items: center;
		min-height: 100vh;
		padding: var(--space-4);
	}

	.panel {
		width: min(22rem, 100%);
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-4);
	}

	h1 {
		font-size: var(--text-xl);
	}

	form {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		width: 100%;
	}

	label {
		font-size: var(--text-sm);
		font-weight: 500;
	}

	input {
		height: 2.375rem;
		padding-inline: var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
	}

	input:hover {
		border-color: var(--line-strong);
	}

	.rule {
		margin: 0 0 var(--space-2);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.forgot {
		margin: 0 0 var(--space-2);
		font-size: var(--text-sm);
	}

	/* Same treatment as the sandbox notices on /forgot-password, /api-keys and /credits/buy,
	   so every admission in the product reads as one thing. */
	.sandbox {
		width: 100%;
		margin: 0 0 var(--space-2);
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in oklch, var(--warning) 40%, var(--line));
		border-radius: var(--radius-md);
		color: var(--warning);
		font-size: var(--text-sm);
	}

	/* A rule with the word sitting in it, rather than two rules and a floating label. */
	.or {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		width: 100%;
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.or::before,
	.or::after {
		content: '';
		flex: 1;
		border-top: 1px solid var(--line);
	}

	.consent {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		margin-block: var(--space-2);
		font-size: var(--text-sm);
		font-weight: 400;
		color: var(--muted);
	}

	.consent input {
		height: auto;
		margin-top: 0.2em;
		flex-shrink: 0;
	}

	.failure {
		margin: 0;
		color: var(--danger);
		font-size: var(--text-sm);
	}

	.switch,
	.staff {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.staff {
		width: 100%;
		padding-top: var(--space-4);
		border-top: 1px solid var(--line);
	}
</style>
