<script lang="ts">
	import { authClient } from '#lib/auth-client';
	import Button from '#lib/components/ui/Button.svelte';
	import { toasts } from '#lib/components/ui/toasts.svelte';
	import { MIN_PASSWORD_LENGTH } from '#lib/config/auth';

	let current = $state('');
	let next = $state('');
	let saving = $state(false);
	let failure = $state<string | null>(null);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		saving = true;
		failure = null;
		try {
			const { error } = await authClient.changePassword({
				currentPassword: current,
				newPassword: next,
				// Someone changing their password usually means a device they no longer trust.
				// Leaving other sessions signed in defeats the point of the change.
				revokeOtherSessions: true
			});
			if (error) throw new Error(error.message ?? 'That password could not be changed.');
			current = '';
			next = '';
			toasts.show('Password changed. Other sessions were signed out.', 'success');
		} catch (thrown) {
			failure = thrown instanceof Error ? thrown.message : 'That password could not be changed.';
		} finally {
			saving = false;
		}
	}
</script>

<form onsubmit={submit}>
	<label for="current-password">Current password</label>
	<input
		id="current-password"
		type="password"
		autocomplete="current-password"
		bind:value={current}
		required
	/>

	<label for="new-password">New password</label>
	<input
		id="new-password"
		type="password"
		autocomplete="new-password"
		minlength={MIN_PASSWORD_LENGTH}
		bind:value={next}
		required
		aria-describedby="new-password-rule"
	/>
	<p id="new-password-rule" class="rule">At least {MIN_PASSWORD_LENGTH} characters.</p>

	{#if failure}
		<p class="failure" role="alert">{failure}</p>
	{/if}

	<Button type="submit" loading={saving}>Change password</Button>
</form>

<style>
	form {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		width: min(22rem, 100%);
	}

	label {
		margin-bottom: var(--space-2);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	label + input {
		margin-bottom: var(--space-4);
	}

	input {
		width: 100%;
		height: 2.375rem;
		padding: 0 var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
	}

	.rule {
		margin: calc(var(--space-3) * -1) 0 var(--space-4);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.failure {
		margin-bottom: var(--space-3);
		color: var(--danger);
		font-size: var(--text-sm);
	}
</style>
