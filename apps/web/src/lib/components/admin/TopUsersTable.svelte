<script lang="ts">
	import Table from '#lib/components/ui/Table.svelte';
	import { formatCredits } from '#lib/utils/credits';
	import type { TopUser } from '#lib/remote/admin-metrics.remote';

	type Props = { rows: TopUser[] };

	let { rows }: Props = $props();
</script>

{#if rows.length === 0}
	<p class="empty">No account made a request in this range.</p>
{:else}
	<Table caption="Accounts by credits spent" hideCaption>
		<thead>
			<tr>
				<th>Account</th>
				<th data-numeric>Credits spent</th>
				<th data-numeric>Requests</th>
			</tr>
		</thead>
		<tbody>
			{#each rows as row (row.userId)}
				<tr>
					<td>
						<!--
							The link is the name, not the row: the next thing an admin does after
							finding the heaviest account is open it (§7.3).
						-->
						<a href="/admin/users/{row.userId}">{row.name || row.email}</a>
						<!--
							Only when there is a name above it. `user.name` is legitimately empty on an
							OAuth account that carries no profile name — the case the fallback exists
							for — and the address would otherwise print twice, stacked.
						-->
						{#if row.name}<span class="email">{row.email}</span>{/if}
					</td>
					<td data-numeric>{formatCredits(row.credits)}</td>
					<td data-numeric>{row.requests.toLocaleString('en-US')}</td>
				</tr>
			{/each}
		</tbody>
	</Table>
{/if}

<style>
	a {
		color: var(--text);
	}

	.email {
		display: block;
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.empty {
		color: var(--muted);
		font-size: var(--text-sm);
		max-width: var(--measure);
	}
</style>
