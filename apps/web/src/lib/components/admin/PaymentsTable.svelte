<script lang="ts">
	import Badge from '#lib/components/ui/Badge.svelte';
	import Table from '#lib/components/ui/Table.svelte';
	import { formatUsd } from '@teggrouter/shared';
	import { formatCredits } from '#lib/utils/credits';
	import { formatDateTime } from '#lib/utils/dates';
	import type { PaymentRow } from '#lib/remote/admin-metrics.remote';

	type Props = { rows: PaymentRow[] };

	let { rows }: Props = $props();

	const TONE = { succeeded: 'success', pending: 'warning', failed: 'danger' } as const;
	const LABEL = { succeeded: 'Succeeded', pending: 'Pending', failed: 'Failed' } as const;

	const hasDetached = $derived(rows.some((row) => row.buyer === null));
	const hasUnsettled = $derived(rows.some((row) => row.status !== 'succeeded'));
</script>

<!--
	`formatUsd` is the app's one money vocabulary and every amount here originates from a pack
	price, so the cents are always zero. It drops trailing cents — correct only for as long as
	that holds; a partial amount or a tax line from DodoPayments would print malformed money,
	and the fix then is one formatter for the whole app, not a second one here.
-->
<Table caption="Credit purchases" hideCaption>
	<thead>
		<tr>
			<th>Started</th>
			<th>Buyer</th>
			<th data-numeric>Amount</th>
			<th data-numeric>Credits</th>
			<th>Status</th>
			<th>Completed</th>
			<th>Reference</th>
		</tr>
	</thead>
	<tbody>
		{#each rows as row (row.id)}
			<tr data-state={row.status}>
				<td>{formatDateTime(row.createdAt)}</td>
				<td>
					{#if row.buyer}
						<span class="name">{row.buyer.name}</span>
						<span class="email">{row.buyer.email}</span>
					{:else}
						<!-- The row outlives the account on purpose (§5). "null" is not a buyer. -->
						<span class="detached">Deleted account</span>
					{/if}
				</td>
				<td data-numeric>{formatUsd(row.amountCents)}</td>
				<!--
					An em dash on anything but a success: `credits_granted` is what the pack would
					have given, and the check constraint keeps it positive on every row — so
					printing it on a failed payment reads as credits somebody received.
				-->
				<td data-numeric>
					{row.status === 'succeeded' ? formatCredits(row.creditsGranted) : '—'}
				</td>
				<td><Badge tone={TONE[row.status]}>{LABEL[row.status]}</Badge></td>
				<td>{row.completedAt ? formatDateTime(row.completedAt) : '—'}</td>
				<td data-mono>{row.dodoPaymentId}</td>
			</tr>
		{/each}
	</tbody>
</Table>

{#if hasUnsettled}
	<p class="note">
		Credits are shown only for a payment that succeeded. A pending or failed payment granted none,
		whatever pack it was for.
	</p>
{/if}

{#if hasDetached}
	<p class="note">
		A payment keeps its row when the account that made it is deleted. The buyer is dropped, the
		payment is not.
	</p>
{/if}

<style>
	/*
	 * A hairline rail rather than a tinted row: a failed payment has to be findable while
	 * scanning a column of successes, and a full wash would fight the status badge that already
	 * carries the word.
	 */
	tr[data-state='failed'] td:first-child {
		box-shadow: inset 2px 0 0 var(--danger);
	}

	tr[data-state='pending'] td:first-child {
		box-shadow: inset 2px 0 0 var(--warning);
	}

	.name {
		display: block;
	}

	.email {
		display: block;
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.detached {
		color: var(--muted);
	}

	.note {
		margin-top: var(--space-3);
		color: var(--muted);
		font-size: var(--text-sm);
		max-width: var(--measure);
	}
</style>
