<script lang="ts">
	import { goto } from '$app/navigation';
	import Button from '#lib/components/ui/Button.svelte';
	import Logo from '#lib/components/layout/Logo.svelte';
	import { authClient } from '#lib/auth-client';

	let { data } = $props();

	let step = $state<'credentials' | 'totp'>('credentials');
	let email = $state('');
	let password = $state('');
	let code = $state('');
	let pending = $state(false);
	let failure = $state<string | null>(null);

	/** Six digits. Written here because braces inside an attribute open a Svelte expression. */
	const CODE_PATTERN = '[0-9]{6}';

	async function submitCredentials(event: SubmitEvent) {
		event.preventDefault();
		pending = true;
		failure = null;

		const { data: result, error } = await authClient.signIn.email({ email, password });

		if (error) {
			// Deliberately not "no such user" or "wrong password": either one tells an attacker
			// which half of the guess was right.
			failure = 'Those credentials were not accepted.';
			pending = false;
			return;
		}

		// A staff account always has TOTP enrolled, so this is the expected branch.
		if (result && 'twoFactorRedirect' in result && result.twoFactorRedirect) {
			step = 'totp';
			pending = false;
			return;
		}

		await goto(data.next);
	}

	async function submitCode(event: SubmitEvent) {
		event.preventDefault();
		pending = true;
		failure = null;

		const { error } = await authClient.twoFactor.verifyTotp({ code });

		if (error) {
			failure = 'That code was not accepted. Codes expire every 30 seconds.';
			pending = false;
			return;
		}

		await goto(data.next);
	}
</script>

<svelte:head><title>Staff sign in — teggrouter</title></svelte:head>

<main>
	<div class="panel">
		<Logo />
		<h1>Staff sign in</h1>

		{#if step === 'credentials'}
			<form onsubmit={submitCredentials}>
				<label for="email">Email</label>
				<input id="email" type="email" autocomplete="username" bind:value={email} required />

				<label for="password">Password</label>
				<input
					id="password"
					type="password"
					autocomplete="current-password"
					bind:value={password}
					required
				/>

				<Button variant="primary" type="submit" loading={pending}>Continue</Button>
			</form>
		{:else}
			<form onsubmit={submitCode}>
				<label for="code">Authentication code</label>
				<input
					id="code"
					inputmode="numeric"
					autocomplete="one-time-code"
					pattern={CODE_PATTERN}
					maxlength="6"
					bind:value={code}
					required
				/>
				<p class="hint">Six digits from your authenticator app.</p>

				<Button variant="primary" type="submit" loading={pending}>Sign in</Button>
			</form>
		{/if}

		{#if failure}
			<p class="failure" role="alert">{failure}</p>
		{/if}

		<!--
			Staff use the same reset flow as everyone else — it does not care about role — and
			without this link there was no way to find it from here. An admin cannot be reset by a
			colleague either (that is refused in `server/auth.ts`, deliberately), so this was the
			only route back and it was unsigned.
		-->
		<p class="recover">
			<a href="/forgot-password">Forgotten your password?</a>
		</p>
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

	.recover {
		font-size: var(--text-sm);
		color: var(--muted);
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

	#code {
		font-family: var(--font-mono);
		letter-spacing: 0.3em;
	}

	.hint {
		margin: 0 0 var(--space-2);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.failure {
		margin: 0;
		color: var(--danger);
		font-size: var(--text-sm);
	}
</style>
