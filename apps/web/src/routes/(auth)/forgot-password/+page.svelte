<script lang="ts">
	import { tick } from 'svelte';
	import Logo from '#lib/components/layout/Logo.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { authClient } from '#lib/auth-client';

	let { data } = $props();

	let email = $state('');
	let sending = $state(false);
	let sent = $state(false);
	let failure = $state<string | null>(null);
	let sentEl = $state<HTMLParagraphElement | null>(null);
	let emailEl = $state<HTMLInputElement | null>(null);

	/**
	 * Three sentences, none of which depends on whether the address has an account: 429 is
	 * counted per connection, INVALID_EMAIL is decided by the string itself, and the last is a
	 * transport failure. That independence is the only reason any of them is safe to show —
	 * this is the page an attacker points a list at.
	 */
	function explain(error: { code?: string; status?: number }): string {
		if (error.status === 429) {
			return 'Too many requests from this connection. Wait about a minute and try again.';
		}
		if (error.code === 'INVALID_EMAIL') return 'That does not look like an email address.';
		return 'The request could not be sent. Check your connection and try again.';
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		sending = true;
		failure = null;

		const { error } = await authClient.requestPasswordReset({
			email,
			// Relative, like the Google callbackURL on the sign-in form: better-auth resolves it
			// against ORIGIN and the origin check accepts a path.
			redirectTo: '/reset-password'
		});

		sending = false;

		if (error) {
			failure = explain(error);
			return;
		}

		sent = true;
		// The button that was just pressed no longer exists. Without this, a keyboard user is
		// left at the top of the document with no sign that anything happened.
		await tick();
		sentEl?.focus();
	}

	/** The same transition in reverse, and it drops focus the same way if left to itself. The
	 *  field is both what came back and what the person pressed the button to change. */
	async function useAnotherAddress() {
		sent = false;
		await tick();
		emailEl?.focus();
	}
</script>

<svelte:head><title>Reset your password — teggrouter</title></svelte:head>

<main>
	<div class="panel">
		<Logo />
		<h1>Reset your password</h1>

		{#if sent}
			<p class="sent" role="status" tabindex="-1" bind:this={sentEl}>
				If that address has an account, a reset link is on its way.
			</p>
			<p class="note">
				The answer is the same either way — we do not say whether an address is registered. The link
				works once and stops working an hour after it is sent. Look in the spam folder before asking
				for another; three requests a minute from one connection is the limit.
			</p>
			<Button variant="ghost" onclick={useAnotherAddress}>Use a different address</Button>
		{:else}
			<p class="lede">
				Enter the address on the account. If it has one, we email a link that lets you set a new
				password. The link works once and stops working an hour after it is sent.
			</p>

			{#if data.mailDriver === 'local'}
				<!-- Never the path: the file it names contains a live, single-use reset token. -->
				<p class="sandbox" role="status">
					No mail provider is configured on this deployment. The message is written to a file on the
					server instead of being sent, and the server log names the file. Nothing will arrive in an
					inbox.
				</p>
			{/if}

			<form onsubmit={submit}>
				<label for="email">Email</label>
				<input
					id="email"
					type="email"
					autocomplete="email"
					bind:value={email}
					bind:this={emailEl}
					required
				/>

				<Button variant="primary" type="submit" loading={sending}>Send the reset link</Button>
			</form>

			{#if failure}
				<p class="failure" role="alert">{failure}</p>
			{/if}
		{/if}

		<p class="back"><a href="/login">Back to sign in</a></p>
	</div>
</main>

<style>
	/* The same shell as AuthForm, duplicated rather than shared: a common AuthShell would be a
	   sixth component for five screens, and these two rules are the whole of it. */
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
		margin-bottom: var(--space-2);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
	}

	input:hover {
		border-color: var(--line-strong);
	}

	/* Same treatment as the sandbox notices on /api-keys and /credits/buy, so the three
	   admissions read as one thing. The margin is theirs to set; here the panel's gap does it. */
	.sandbox {
		width: 100%;
		margin: 0;
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in oklch, var(--warning) 40%, var(--line));
		border-radius: var(--radius-md);
		color: var(--warning);
		font-size: var(--text-sm);
	}

	.sent {
		margin: 0;
	}

	.sent:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: var(--space-1);
	}

	.lede,
	.note,
	.back {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.failure {
		margin: 0;
		color: var(--danger);
		font-size: var(--text-sm);
	}
</style>
