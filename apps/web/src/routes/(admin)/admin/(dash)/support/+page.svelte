<script lang="ts">
	import Badge from '#lib/components/ui/Badge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Pagination from '#lib/components/ui/Pagination.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import Table from '#lib/components/ui/Table.svelte';
	import { formatDateTime } from '#lib/utils/dates';
	import {
		listAdminTickets,
		type QueueAssignment,
		type QueueStatusFilter,
		type TicketStatus
	} from '#lib/remote/admin-support.remote';

	let { data } = $props();

	/*
	 * The queue is scoped server-side: §6.2 gives a moderator the tickets assigned to them and
	 * the ones still open, an admin everything. The role decides the copy, not the contents —
	 * a page that promised "every ticket" to a moderator would be describing someone else's
	 * screen, and an empty result would read as "nobody has written" when it means "nothing
	 * here is yours".
	 */
	const scoped = $derived(data.role !== 'admin');

	let status = $state<QueueStatusFilter>('open');
	let assignment = $state<QueueAssignment>('everyone');
	let currentPage = $state(1);

	const filter = $derived({ status, assignment, page: currentPage });

	/*
	 * Awaited in a `$derived` rather than in an `{#await}` block. The block would follow the
	 * filter — a new argument builds a new promise — but it resolves once and never hears a
	 * `refresh()`, so the first thing on this side that invalidates the queue would leave the
	 * table showing rows that have already changed. The reactive form has no such edge.
	 */
	const queue = $derived(await listAdminTickets(filter));

	/*
	 * Staff-side labels. The shared `TicketStatusBadge` says "Needs your reply" for `pending`,
	 * which is true for the customer and exactly backwards here — a moderator reading it would
	 * answer a ticket that is already waiting on the other side. That component belongs to
	 * `(app)` and is not ours to change, so the queue spells the same states from this side.
	 * All three stay neutral: in a queue most tickets are open, and a colour on every row is a
	 * colour that has stopped meaning anything. The only coloured badge here is the report.
	 */
	const STATUS_LABELS: Record<TicketStatus, string> = {
		open: 'Open',
		pending: 'Waiting on customer',
		closed: 'Closed'
	};

	// Every filter change resets the page: page 3 of a one-page result is an empty table that
	// reads exactly like an empty queue. An `$effect` watching the filters would do the same
	// thing one frame later, and would also fight a page chosen at the same moment.
	function resetPage() {
		currentPage = 1;
	}

	function clearFilters() {
		status = 'all';
		assignment = 'everyone';
		currentPage = 1;
	}
</script>

<svelte:head><title>Support queue — teggrouter admin</title></svelte:head>

<h1>Support queue</h1>

<p class="lede">
	{#if scoped}
		The tickets assigned to you, and every ticket still open.
	{:else}
		Every ticket customers have opened.
	{/if}
	Tickets reported to an admin come first, then the most recent activity. Replying assigns a ticket to
	you if nobody has claimed it.
</p>

<!--
	Outside the boundary on purpose: reading a count out here — "Open (12)" — would pull the
	controls into the suspended region and swap them for a skeleton on every change, taking
	the focus with them mid-interaction.
-->
<div class="filters">
	<label class="field">
		<span>Status</span>
		<select bind:value={status} onchange={resetPage}>
			<option value="open">Open</option>
			<option value="pending">Waiting on customer</option>
			<option value="closed">Closed</option>
			<option value="all">Every status</option>
		</select>
	</label>

	<label class="field">
		<span>Assignment</span>
		<select bind:value={assignment} onchange={resetPage}>
			<option value="mine">Assigned to me</option>
			<option value="unassigned">Unassigned</option>
			<option value="everyone">Everyone</option>
		</select>
	</label>
</div>

<svelte:boundary>
	{#snippet pending()}
		<Skeleton height="16rem" label="Loading the queue" />
	{/snippet}

	{#if queue.counts.escalated > 0}
		<p class="reported" role="status">
			{queue.counts.escalated}
			{queue.counts.escalated === 1 ? 'ticket in the queue is' : 'tickets in the queue are'}
			reported to an admin.
		</p>
	{/if}

	{#if queue.counts.total === 0}
		<p class="empty">
			{#if scoped}
				Nothing is in your queue. A ticket appears here when a customer opens one, and stays while
				it is open or assigned to you.
			{:else}
				No tickets have been opened yet. When a customer writes from their account, the ticket
				appears here.
			{/if}
		</p>
	{:else if queue.rows.length === 0}
		<p class="empty">No tickets match these filters.</p>
		<Button size="sm" onclick={clearFilters}>Clear the filters</Button>
	{:else}
		{@const first = (queue.page - 1) * queue.pageSize + 1}
		{@const last = first + queue.rows.length - 1}

		<p class="summary">
			Showing {first}–{last} of {queue.counts.matching}
			{queue.counts.matching === 1 ? 'ticket' : 'tickets'}. Reported tickets first, then by last
			activity.
		</p>

		<Table caption="Support tickets" hideCaption>
			<thead>
				<tr>
					<th>Subject</th>
					<th>Requester</th>
					<th>Status</th>
					<th>Assignee</th>
					<th>Last activity</th>
				</tr>
			</thead>
			<tbody>
				{#each queue.rows as row (row.id)}
					<tr>
						<td>
							<a href="/admin/support/{row.id}">{row.subject}</a>
							{#if row.escalatedAt}
								<Badge tone="danger">Reported to an admin</Badge>
							{/if}
						</td>
						<td>
							{row.requesterName}
							<span class="email">{row.requesterEmail}</span>
						</td>
						<td><Badge>{STATUS_LABELS[row.status]}</Badge></td>
						<td class:muted={!row.assignedToMe && row.assigneeName === null}>
							{row.assignedToMe ? 'You' : (row.assigneeName ?? 'Unassigned')}
						</td>
						<td>{formatDateTime(row.updatedAt)}</td>
					</tr>
				{/each}
			</tbody>
		</Table>

		<div class="pager">
			<!-- The server clamps a page number past the end, so the control follows its answer
			     rather than what was asked for. -->
			<Pagination
				page={queue.page}
				pageCount={queue.pageCount}
				onchange={(next) => (currentPage = next)}
			/>
		</div>
	{/if}
</svelte:boundary>

<style>
	h1 {
		margin-bottom: var(--space-3);
	}

	.lede {
		max-width: var(--measure);
		color: var(--muted);
		margin-bottom: var(--space-5);
	}

	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-4);
		padding-bottom: var(--space-5);
		margin-bottom: var(--space-5);
		border-bottom: 1px solid var(--line);
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.field span {
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	select {
		height: 2.375rem;
		padding: 0 var(--space-2);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: var(--text-sm);
		max-width: 16rem;
	}

	.reported {
		max-width: var(--measure);
		margin-bottom: var(--space-5);
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in oklch, var(--warning) 40%, var(--line));
		border-radius: var(--radius-md);
		color: var(--warning);
		font-size: var(--text-sm);
	}

	.empty {
		max-width: var(--measure);
		color: var(--muted);
		margin-bottom: var(--space-4);
	}

	.summary {
		color: var(--muted);
		font-size: var(--text-sm);
		margin-bottom: var(--space-4);
	}

	/* The address is how two accounts with the same name are told apart, so it sits under the
	   name rather than in a column of its own. */
	.email {
		display: block;
		font-size: var(--text-sm);
		color: var(--muted);
	}

	.muted {
		color: var(--muted);
	}

	.pager {
		margin-top: var(--space-5);
	}
</style>
