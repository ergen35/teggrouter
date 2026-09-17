<script lang="ts">
	import Table from '#lib/components/ui/Table.svelte';
	import { formatCreditDelta } from '#lib/utils/credits';
	import type { Movement } from '#lib/remote/credits.remote';

	type Props = { movements: Movement[] };

	let { movements }: Props = $props();

	const formatDate = (d: Date) =>
		new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
</script>

{#if movements.length === 0}
	<p class="empty">
		Nothing here yet. Purchases and any credit an admin adds will both show up in this list.
	</p>
{:else}
	<!-- The sentence the table proves, before the table. -->
	<p class="summary">
		{movements.length} movement{movements.length === 1 ? '' : 's'}, newest first. Purchases and
		admin adjustments in one list.
	</p>

	<Table caption="Credit movements" hideCaption>
		<thead>
			<tr>
				<th>Date</th>
				<th>Type</th>
				<th>Detail</th>
				<th data-numeric>Credits</th>
			</tr>
		</thead>
		<tbody>
			{#each movements as movement (movement.id)}
				<tr>
					<td>{formatDate(movement.at)}</td>
					<td>{movement.label}</td>
					<td class="detail">{movement.detail ?? '—'}</td>
					<td data-numeric>{formatCreditDelta(movement.amount)}</td>
				</tr>
			{/each}
		</tbody>
	</Table>
{/if}

<style>
	.summary,
	.empty {
		color: var(--muted);
		font-size: var(--text-sm);
		max-width: var(--measure);
	}

	.detail {
		color: var(--muted);
		max-width: 32ch;
	}
</style>
