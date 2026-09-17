<script lang="ts">
	import Badge from '#lib/components/ui/Badge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import Table from '#lib/components/ui/Table.svelte';
	import { toasts } from '#lib/components/ui/toasts.svelte';
	import { formatDate } from '#lib/utils/dates';
	import { revokeApiKey, type ApiKey } from '#lib/remote/api-keys.remote';

	type Props = { keys: ApiKey[] };

	let { keys }: Props = $props();

	/** The key awaiting confirmation. Holding the row, not just the id, lets the dialog name it. */
	let pending = $state<ApiKey | null>(null);
	/** Separate from `pending` because `Dialog` binds a boolean — Escape has to write somewhere. */
	let confirming = $state(false);
	let working = $state(false);

	function ask(key: ApiKey) {
		pending = key;
		confirming = true;
	}

	async function confirmRevoke() {
		if (!pending) return;
		const name = pending.name;
		working = true;
		try {
			await revokeApiKey({ id: pending.id });
			confirming = false;
			toasts.show(`“${name}” was revoked.`, 'success');
		} catch {
			// Kept open: the user's decision has not been carried out, and closing the dialog
			// would look exactly like success.
			toasts.show(`“${name}” could not be revoked. Try again.`, 'danger');
		} finally {
			working = false;
		}
	}
</script>

<Table caption="Your API keys" hideCaption>
	<thead>
		<tr>
			<th>Name</th>
			<th>Key</th>
			<th>Created</th>
			<th>Last used</th>
			<th><span class="visually-hidden">Actions</span></th>
		</tr>
	</thead>
	<tbody>
		{#each keys as key (key.id)}
			<tr class:revoked={key.revokedAt !== null}>
				<td>
					{key.name}
					{#if key.revokedAt}
						<Badge tone="neutral">Revoked</Badge>
					{/if}
				</td>
				<td data-mono>{key.keyPrefix}…</td>
				<td>{formatDate(key.createdAt)}</td>
				<!--
					Written by the ingestion service as requests arrive. A key created before that
					service runs reads "Never" truthfully — it has genuinely served no request.
				-->
				<td>{key.lastUsedAt ? formatDate(key.lastUsedAt) : 'Never'}</td>
				<td class="action">
					{#if !key.revokedAt}
						<Button size="sm" variant="ghost" onclick={() => ask(key)}>
							Revoke<span class="visually-hidden"> {key.name}</span>
						</Button>
					{/if}
				</td>
			</tr>
		{/each}
	</tbody>
</Table>

<Dialog bind:open={confirming} title="Revoke this key?">
	<p>
		Any editor or script still sending <strong>{pending?.name}</strong> stops working the moment you confirm.
		The key cannot be restored, and creating a new one gives you a different secret to paste everywhere
		it was used.
	</p>

	{#snippet footer()}
		<Button variant="ghost" onclick={() => (confirming = false)} disabled={working}>Keep it</Button>
		<Button variant="danger" onclick={confirmRevoke} loading={working}>Revoke key</Button>
	{/snippet}
</Dialog>

<style>
	/* Revoked rows stay in place but stop competing for attention. */
	.revoked td {
		color: var(--muted);
	}

	.action {
		text-align: right;
		width: 1%;
		white-space: nowrap;
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
