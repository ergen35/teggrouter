<script lang="ts">
	import { untrack } from 'svelte';
	import Logo from '#lib/components/layout/Logo.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { authClient } from '#lib/auth-client';
	import { MIN_PASSWORD_LENGTH } from '#lib/config/auth';

	let { data } = $props();

	let password = $state('');
	let again = $state('');
	let saving = $state(false);
	let failure = $state<string | null>(null);
	let done = $state(false);
	/*
	 * Starts from the load — a link with no token, or one better-auth already refused, is spent
	 * before anything is typed — and is set again when the server answers INVALID_TOKEN at
	 * submit time, so a token that expires while the form is open lands on the same screen with
	 * the same way out rather than on an error the person cannot act on. `untrack` says that
	 * the load value is a starting point and not a source: once the form has answered, the
	 * answer wins.
	 */
	let dead = $state(untrack(() => Boolean(data.linkError) || !data.token));

	function explain(error: { code?: string; status?: number }): string {
		if (error.status === 429) {
			return 'Too many attempts from this connection. Wait about a minute and try again.';
		}

		switch (error.code) {
			case 'PASSWORD_TOO_SHORT':
				return `Passwords need at least ${MIN_PASSWORD_LENGTH} characters.`;
			case 'PASSWORD_TOO_LONG':
				return 'That password is too long.';
			default:
				return 'The password could not be set. Request a new link and try again.';
		}
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		failure = null;

		// Checked here, before any request: the server is never told the second value, and a
		// round trip to learn what the browser already knows is a round trip that can also fail.
		if (password !== again) {
			failure = 'The two passwords do not match.';
			return;
		}

		saving = true;
		const { error } = await authClient.resetPassword({
			newPassword: password,
			token: data.token!
		});
		saving = false;

		if (error) {
			// Spent, or expired between the mail and this submit. The dead state is the only
			// screen with a way forward, so it replaces the form instead of sitting above it.
			if (error.code === 'INVALID_TOKEN') {
				dead = true;
				return;
			}

			failure = explain(error);
			return;
		}

		done = true;
	}
</script>

<svelte:head><title>Reset your password — teggrouter</title></svelte:head>

<main>
	<div class="panel">
		<Logo />

		{#if done}
			<h1>Your password is set</h1>
			<p class="lede">
				Every session on this account was signed out. Sign in with the new password.
			</p>
			<!-- No timed redirect. The sentence above is the one thing worth reading here, and a
			     `goto` two seconds later is a redirect that eats it. -->
			<Button variant="primary" href="/login">Sign in</Button>
		{:else if dead}
			<h1>That reset link no longer works</h1>
			<p class="lede">
				A reset link can be used once, and stops working an hour after it is sent. This one has been
				used already, has expired, or arrived incomplete.
			</p>

			{#if data.mailDriver === 'local'}
				<p class="sandbox" role="status">
					No mail provider is configured on this deployment. Reset messages are written to a file on
					the server rather than sent.
				</p>
			{/if}

			<Button variant="primary" href="/forgot-password">Request a new link</Button>
			<p class="back"><a href="/login">Back to sign in</a></p>
		{:else}
			<h1>Choose a new password</h1>

			{#if data.mailDriver === 'local'}
				<!-- Never the path: the file it names contains the token this page is about to spend. -->
				<p class="sandbox" role="status">
					No mail provider is configured on this deployment. Reset messages are written to a file on
					the server rather than sent.
				</p>
			{/if}

			<form onsubmit={submit}>
				<label for="password">New password</label>
				<input
					id="password"
					type="password"
					autocomplete="new-password"
					minlength={MIN_PASSWORD_LENGTH}
					bind:value={password}
					required
					aria-describedby="password-rule"
				/>
				<p id="password-rule" class="rule">At least {MIN_PASSWORD_LENGTH} characters.</p>

				<label for="again">New password again</label>
				<input id="again" type="password" autocomplete="new-password" bind:value={again} required />

				<!-- `revokeSessionsOnPasswordReset` deletes every session on the user, not every other
				     one, and /forgot-password deliberately lets a signed-in visitor through — so this
				     browser is inside the blast radius often enough to be named in the sentence. -->
				<p class="consequence">
					Setting this password signs out every session on this account, this browser included if
					you are signed in on it, and this link stops working. You will sign in again with the new
					password.
				</p>

				<Button variant="primary" type="submit" loading={saving}>Set the new password</Button>
			</form>

			{#if failure}
				<p class="failure" role="alert">{failure}</p>
			{/if}

			<p class="back"><a href="/login">Back to sign in</a></p>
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
		color: var(--text);
		font: inherit;
	}

	input:hover {
		border-color: var(--line-strong);
	}

	.rule {
		margin: 0 0 var(--space-2);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	/* The consequence sits against the button it belongs to, not in the lede where it would be
	   read before there is anything to apply it to. */
	.consequence {
		margin: var(--space-2) 0 var(--space-2);
		font-size: var(--text-sm);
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
