<script lang="ts">
	import { API_BASE_URL } from '$app/env/public';
	import ApiKeyTable from '#lib/components/api-keys/ApiKeyTable.svelte';
	import RevealedKey from '#lib/components/api-keys/RevealedKey.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import { createApiKey, getApiKeys } from '#lib/remote/api-keys.remote';

	let { data } = $props();

	const name = $derived(createApiKey.fields.name);

	/*
	 * Awaited in a `$derived`, not in an `{#await}` block. A query refreshed from the server —
	 * which `createApiKey` does — updates the resource, and only the reactive form reads that
	 * update. `{#await getApiKeys()}` resolves once and then shows a list that is quietly out
	 * of date, which is worse than showing nothing.
	 */
	const keys = $derived(await getApiKeys());
</script>

<svelte:head><title>API keys — teggrouter</title></svelte:head>

<h1>API keys</h1>

<p class="lede">
	A key authenticates your requests to <code>{API_BASE_URL}</code> and spends credits from this account.
	Give each editor or machine its own, so losing one means revoking one.
</p>

{#if data.driver === 'local'}
	<p class="sandbox" role="status">
		No gateway is configured on this deployment. Keys created here begin with
		<code>sk-local-</code> and authenticate against nothing — they exist so this page can be exercised,
		not so they can be used.
	</p>
{/if}

{#if createApiKey.result}
	<RevealedKey secret={createApiKey.result.secret} name={createApiKey.result.name} />
{/if}

<form {...createApiKey}>
	<label for="key-name">Name</label>
	<div class="row">
		<input
			{...name.as('text')}
			id="key-name"
			placeholder="Laptop, CI, Zed…"
			autocomplete="off"
			maxlength="60"
		/>
		<Button variant="primary" type="submit" loading={Boolean(createApiKey.pending)}>
			Create key
		</Button>
	</div>
	{#each createApiKey.fields.allIssues() ?? [] as issue (issue.message)}
		<p class="issue" role="alert">{issue.message}</p>
	{/each}
</form>

<h2>Your keys</h2>

<svelte:boundary>
	{#snippet pending()}
		<Skeleton height="8rem" label="Loading your keys" />
	{/snippet}

	{#if keys.length === 0}
		<p class="empty">
			You have no keys yet. Create one above; you will see it once, at that moment only.
		</p>
	{:else}
		<ApiKeyTable {keys} />
	{/if}
</svelte:boundary>

<style>
	h1 {
		margin-bottom: var(--space-3);
	}

	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-3);
	}

	.lede {
		max-width: var(--measure);
		color: var(--muted);
		margin-bottom: var(--space-5);
	}

	.sandbox {
		max-width: var(--measure);
		margin-bottom: var(--space-5);
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in oklch, var(--warning) 40%, var(--line));
		border-radius: var(--radius-md);
		color: var(--warning);
		font-size: var(--text-sm);
	}

	form {
		max-width: 30rem;
		margin-bottom: var(--space-7);
	}

	label {
		display: block;
		margin-bottom: var(--space-2);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	.row {
		display: flex;
		gap: var(--space-2);
	}

	input {
		flex: 1;
		min-width: 0;
		height: 2.375rem;
		padding: 0 var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: var(--text-base);
	}

	.issue {
		margin-top: var(--space-2);
		color: var(--danger);
		font-size: var(--text-sm);
	}

	.empty {
		max-width: var(--measure);
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
