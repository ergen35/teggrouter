<script lang="ts">
	import Badge from '#lib/components/ui/Badge.svelte';
	import Table from '#lib/components/ui/Table.svelte';
	import { formatCredits } from '#lib/utils/credits';
	import { formatDate } from '#lib/utils/dates';
	import type { UserRow } from '#lib/remote/admin-users.remote';

	type Props = {
		rows: UserRow[];
		/** What was searched for, so an empty result can say what it looked for. */
		searchTerm: string;
	};

	let { rows, searchTerm }: Props = $props();
</script>

{#if rows.length === 0}
	<p class="empty">
		{#if searchTerm === ''}
			No accounts yet. An account appears here as soon as someone signs up.
		{:else}
			No account matches “{searchTerm}”. The search looks at any part of a name or an email address.
		{/if}
	</p>
{:else}
	<Table caption="Accounts" hideCaption>
		<thead>
			<tr>
				<th>Name</th>
				<th>Email</th>
				<th data-numeric>Balance</th>
				<th data-numeric>Active keys</th>
				<th>Joined</th>
				<th>Status</th>
			</tr>
		</thead>
		<tbody>
			{#each rows as row (row.id)}
				<tr>
					<td>
						<!--
							The link is the name, not the row: a clickable `<tr>` cannot be reached with
							a keyboard and gives a screen reader nothing to announce.
						-->
						<a href="/admin/users/{row.id}">{row.name || row.email}</a>
					</td>
					<td data-mono>{row.email}</td>
					<td data-numeric>{formatCredits(row.balance)}</td>
					<td data-numeric>{row.activeKeys}</td>
					<td>{formatDate(row.createdAt)}</td>
					<td>
						<span class="status">
							{#if row.banned}
								<Badge tone="danger">Banned</Badge>
							{/if}
							<!--
								Shown because it is the reason the ban control is missing on that
								account's own page — otherwise the absence looks like a bug.
							-->
							{#if row.staff}
								<Badge>{row.staff === 'admin' ? 'Admin' : 'Moderator'}</Badge>
							{/if}
						</span>
					</td>
				</tr>
			{/each}
		</tbody>
	</Table>
{/if}

<style>
	.empty {
		max-width: var(--measure);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.status {
		display: inline-flex;
		gap: var(--space-2);
		white-space: nowrap;
	}
</style>
