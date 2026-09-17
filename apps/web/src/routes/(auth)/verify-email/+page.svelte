<script lang="ts">
	import Logo from '#lib/components/layout/Logo.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { authClient } from '#lib/auth-client';

	let { data } = $props();

	let sending = $state(false);
	let sent = $state(false);
	let failure = $state<string | null>(null);

	function explain(error: { code?: string; status?: number }): string {
		if (error.status === 429) {
			return 'Too many requests from this connection. Wait about a minute and try again.';
		}
		if (error.code === 'EMAIL_ALREADY_VERIFIED') {
			return 'That address is already confirmed. Reload this page.';
		}
		return 'The link could not be sent. Try again in a moment.';
	}

	/**
	 * Always the session's own address, never a field. An address field here would let anyone
	 * ask us to mail a stranger, and `/send-verification-email` would take the request.
	 */
	async function resend() {
		sending = true;
		sent = false;
		failure = null;

		const { error } = await authClient.sendVerificationEmail({
			email: data.email!,
			// `?checked=1` is what tells "you just confirmed" from "you wandered in" when the
			// confirmation lands in a browser with no session. better-auth appends `&error=` when
			// the callbackURL already carries a query, so the failure path keeps both.
			callbackURL: '/verify-email?checked=1'
		});

		sending = false;

		if (error) {
			failure = explain(error);
			return;
		}

		sent = true;
	}
</script>

<svelte:head><title>Confirm your email address — teggrouter</title></svelte:head>

{#snippet explainer()}
	<p class="lede">
		teggrouter sends two things to this address: a warning when your credits are nearly spent, and a
		receipt after a purchase. Until it is confirmed we have no way to know it belongs to you rather
		than to whoever it was typed in as.
	</p>
{/snippet}

{#snippet localNotice()}
	{#if data.mailDriver === 'local'}
		<p class="sandbox" role="status">
			No mail provider is configured on this deployment. The confirmation message is written to a
			file on the server rather than sent.
		</p>
	{/if}
{/snippet}

{#snippet resendControl()}
	<!-- "on its way" is the strongest claim this code can make: a transport failure is caught
	     and logged server-side, so a send that Resend refused still answers success here. -->
	<Button variant="primary" loading={sending} onclick={resend}>Send a new link</Button>

	{#if sent}
		<p class="sent" role="status">
			A new link is on its way to {data.email}. It stops working an hour after it is sent.
		</p>
	{/if}

	{#if failure}
		<p class="failure" role="alert">{failure}</p>
	{/if}
{/snippet}

<main>
	<div class="panel">
		<Logo />

		<!-- `verified` is checked before `linkError` on purpose: a confirmed address and a link
		     that has since expired arrive together often enough, and "that link did not work" is
		     the wrong headline for someone whose address is already confirmed. -->
		{#if data.signedIn && data.verified}
			<h1>Your email address is confirmed</h1>
			<p class="lede">Balance warnings and purchase receipts go to {data.email}.</p>
			<Button variant="primary" href="/dashboard">Go to the dashboard</Button>
		{:else if data.linkError}
			<h1>That confirmation link did not work</h1>
			<p class="lede">
				{#if data.linkError === 'TOKEN_EXPIRED'}
					The link expired. A confirmation link lasts an hour.
				{:else}
					The link is not valid. It may have been cut short by the mail client, or replaced by a
					newer one.
				{/if}
			</p>

			{@render explainer()}

			{#if data.signedIn}
				{@render localNotice()}
				{@render resendControl()}
			{:else}
				<p class="lede">Sign in and we will send a new one.</p>
				<Button variant="primary" href="/login?next=%2Fverify-email">Sign in</Button>
			{/if}
		{:else if !data.signedIn && data.returned}
			<!-- `?checked=1` is our own callbackURL and nothing more. No token was checked here and
			     there is no session to read `emailVerified` from, so anyone who types this URL lands
			     in this branch too. It says what the page knows rather than asserting the result. -->
			<h1>That confirmation link has been processed</h1>
			<p class="lede">
				Nothing is signed in here, so this page cannot check the outcome. If the link had not
				already been used and had not expired, the address is confirmed now. Sign in to see.
			</p>
			<Button variant="primary" href="/login">Sign in</Button>
		{:else if data.signedIn}
			<h1>Confirm your email address</h1>
			<p class="lede">
				We sent a link to {data.email} when the account was created. It has not been used yet.
			</p>

			{@render explainer()}
			{@render localNotice()}
			{@render resendControl()}

			<p class="back"><a href="/dashboard">Back to the dashboard</a></p>
		{:else}
			<h1>Confirm your email address</h1>
			<p class="lede">
				Sign in first. A confirmation link is only ever sent to the address on your own account.
			</p>
			<Button variant="primary" href="/login?next=%2Fverify-email">Sign in</Button>
		{/if}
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

	/* Same treatment as the sandbox notices on /api-keys and /credits/buy; the panel's gap
	   stands in for their margin. */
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
		font-size: var(--text-sm);
	}

	.lede,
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
