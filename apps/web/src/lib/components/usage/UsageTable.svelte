<script lang="ts">
	import Badge from '#lib/components/ui/Badge.svelte';
	import Table from '#lib/components/ui/Table.svelte';
	import { formatCredits } from '#lib/utils/credits';
	import { formatDateTime } from '#lib/utils/dates';
	import type { UsageRow } from '#lib/remote/usage.remote';

	type Props = { rows: UsageRow[] };

	let { rows }: Props = $props();

	const TONE = { success: 'success', error: 'danger', timeout: 'warning' } as const;
</script>

<Table caption="Recent requests" hideCaption>
	<thead>
		<tr>
			<th>When</th>
			<th>Model</th>
			<th data-numeric>Tokens</th>
			<th data-numeric>Latency</th>
			<th data-numeric>Credits</th>
			<th>Status</th>
		</tr>
	</thead>
	<tbody>
		{#each rows as row (row.id)}
			<tr>
				<td>{formatDateTime(row.at)}</td>
				<!-- The catalogue name when we have one, the gateway's own name when we do not. -->
				<td>{row.displayName ?? row.model}</td>
				<td data-numeric>{row.tokens?.toLocaleString('en-US') ?? '—'}</td>
				<td data-numeric>{row.latencyMs ? `${row.latencyMs.toLocaleString('en-US')} ms` : '—'}</td>
				<!--
					An em dash, not a zero: no cost reported means the request was never debited
					(§8.1bis), which is a different fact from having cost nothing.
				-->
				<td data-numeric>{row.credits === null ? '—' : formatCredits(row.credits)}</td>
				<td>
					<Badge tone={TONE[row.status as keyof typeof TONE] ?? 'neutral'}>{row.status}</Badge>
				</td>
			</tr>
		{/each}
	</tbody>
</Table>
