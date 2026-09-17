<script lang="ts">
	import Table from '#lib/components/ui/Table.svelte';
	import TicketStatusBadge from './TicketStatusBadge.svelte';
	import { formatDate } from '#lib/utils/dates';
	import type { TicketSummary } from '#lib/remote/support.remote';

	type Props = { tickets: TicketSummary[] };

	let { tickets }: Props = $props();
</script>

<Table caption="Your support tickets" hideCaption>
	<thead>
		<tr>
			<th>Subject</th>
			<th>Status</th>
			<th>Last activity</th>
		</tr>
	</thead>
	<tbody>
		{#each tickets as ticket (ticket.id)}
			<tr>
				<td><a href="/support/{ticket.id}">{ticket.subject}</a></td>
				<td><TicketStatusBadge status={ticket.status} /></td>
				<td>{formatDate(ticket.updatedAt)}</td>
			</tr>
		{/each}
	</tbody>
</Table>
