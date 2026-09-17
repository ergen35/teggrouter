<script lang="ts">
	import { goto } from '$app/navigation';
	import { authClient } from '#lib/auth-client';
	import Button from '#lib/components/ui/Button.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import { formatCredits } from '#lib/utils/credits';

	type Props = {
		hasPassword: boolean;
		balance: string;
		activeKeys: number;
	};

	let { hasPassword, balance, activeKeys }: Props = $props();

	let open = $state(false);
	let password = $state('');
	let typed = $state('');
	let working = $state(false);
	let failure = $state<string | null>(null);

	const CONFIRMATION = 'DELETE';

	// Without a password there is nothing to prove intent with, so the word is typed instead.
	const ready = $derived(hasPassword ? password.length > 0 : typed === CONFIRMATION);

	async function remove() {
		working = true;
		failure = null;
		try {
			const { error } = await authClient.deleteUser(hasPassword ? { password } : {});
			if (error) throw new Error(error.message ?? 'The account could not be deleted.');
			await goto('/?deleted=1', { invalidateAll: true });
		} catch (thrown) {
			failure = thrown instanceof Error ? thrown.message : 'The account could not be deleted.';
		} finally {
			working = false;
		}
	}
</script>

<Button variant="danger" onclick={() => (open = true)}>Delete my account</Button>

<Dialog bind:open title="Delete your account?">
	<!--
		Every consequence is named before the control that commits them, with the figure rather
		than the idea of a figure: the credits are the part people do not expect to lose.
	-->
	<p>This cannot be undone. When you confirm:</p>
	<ul>
		<li>
			your remaining <strong>{formatCredits(balance)} credits are forfeited</strong> — they are not refunded,
			in money or otherwise;
		</li>
		<li>
			{#if activeKeys > 0}
				your {activeKeys} active API key{activeKeys === 1 ? '' : 's'} stop working immediately;
			{:else}
				any API key you create from now on stops working immediately;
			{/if}
		</li>
		<li>your profile, keys and support history are deleted.</li>
	</ul>
	<p class="kept">
		Records of payments already made are kept without your name attached, because tax law requires
		them to exist.
	</p>

	{#if hasPassword}
		<label>
			<span>Confirm with your password</span>
			<input type="password" bind:value={password} autocomplete="current-password" />
		</label>
	{:else}
		<label>
			<span>Type {CONFIRMATION} to confirm</span>
			<input type="text" bind:value={typed} autocomplete="off" spellcheck="false" />
		</label>
		<p class="hint">
			You signed in with a provider rather than a password. If this fails, sign out and back in —
			deletion needs a session started recently.
		</p>
	{/if}

	{#if failure}
		<p class="failure" role="alert">{failure}</p>
	{/if}

	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)} disabled={working}
			>Keep my account</Button
		>
		<Button variant="danger" onclick={remove} loading={working} disabled={!ready}>
			Delete and forfeit {formatCredits(balance)} credits
		</Button>
	{/snippet}
</Dialog>

<style>
	ul {
		margin: 0 0 var(--space-4);
		padding-left: var(--space-5);
	}

	li + li {
		margin-top: var(--space-2);
	}

	.kept {
		font-size: var(--text-sm);
	}

	label {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		margin-top: var(--space-4);
	}

	label span {
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	input {
		height: 2.375rem;
		padding: 0 var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
	}

	.hint {
		margin-top: var(--space-2);
		font-size: var(--text-sm);
	}

	.failure {
		margin-top: var(--space-3);
		color: var(--danger);
		font-size: var(--text-sm);
	}
</style>
