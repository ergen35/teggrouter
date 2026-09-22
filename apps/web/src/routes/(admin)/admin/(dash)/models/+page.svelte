<script lang="ts">
	import Badge from '#lib/components/ui/Badge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import Table from '#lib/components/ui/Table.svelte';
	import ModelToggleRow from '#lib/components/admin/ModelToggleRow.svelte';
	import { listAdminModels } from '#lib/remote/admin-models.remote';

	let { data } = $props();

	/*
	 * Decides what is drawn, nothing more. Enforcement is `requireAdminActor()` inside every
	 * write in `admin-models.remote.ts` — a moderator who forges the request gets a 403 whatever
	 * their page happened to render.
	 */
	const isAdmin = $derived(data.role === 'admin');

	/*
	 * Awaited in a `$derived`, not in an `{#await}` block. `setModelActive` calls
	 * `listAdminModels().refresh()` on the server, and an `{#await}` resolves once and never
	 * hears it: the row would flip in the database while the badge went on saying the old thing.
	 */
	const rows = $derived(await listAdminModels());

	/** Copied from the public catalogue, so the two screens cannot report one ratio two ways. */
	const percent = (ratio: number) => `${(ratio * 100).toFixed(ratio > 0.999 ? 2 : 1)}%`;
</script>

<svelte:head><title>Models — teggrouter admin</title></svelte:head>

<h1>Models</h1>

{#if isAdmin}
	<p class="lede">
		Every model in the catalogue, listed or not. A model's description, pricing note and reference
		links are edited on its own page.
	</p>
{:else}
	<p class="lede">
		Every model in the catalogue, listed or not. This list is read-only for your role — activating,
		deactivating and describing a model is an admin's job.
	</p>
{/if}

{#if isAdmin}
	<!--
		The consequence of the control, above the control, naming what actually happens rather
		than the idea of it. Every toggle in the table points at this paragraph through
		`aria-describedby`.
	-->
	<p class="note" id="deactivate-note">
		Deactivating a model takes it off <code>/models</code> straight away and makes its page return 404
		for visitors. It does not stop the proxy serving that model to a key that names it.
	</p>
	<!--
		Activating is the other direction and has its own consequence, so it needs its own
		sentence: one note wired to both buttons described the opposite of what half of them do,
		and the half it misdescribed is the one that publishes text to the open web.
	-->
	<p class="note" id="activate-note">
		Activating publishes the model on <code>/models</code> immediately, including its description exactly
		as written. A model whose page has never been edited publishes the blank template.
	</p>
	<!--
		Distinct from the pair above, and wired to the other form in `ModelToggleRow`: this one
		never touches `/models` or the proxy, it only records a technical observation.
	-->
	<p class="note" id="mark-unavailable-note">
		Marking a model down flags it as not working right now. It stays listed, keeps answering
		requests from any key that names it, and shows an "Unavailable" badge here and on its own page —
		a manual signal ahead of whatever traffic would otherwise notice.
	</p>
	<p class="note" id="mark-available-note">
		Marking a model up clears that flag. It does not verify the model actually works — that is on
		whoever clicks it.
	</p>
{/if}

<svelte:boundary>
	{#snippet pending()}
		<Skeleton height="18rem" label="Loading the catalogue" />
	{/snippet}

	{#if rows.length === 0}
		<p class="empty">
			The catalogue is empty. Models arrive with the database — nothing in this interface creates
			one.
		</p>
	{:else}
		{@const activeCount = rows.filter((row) => row.isActive).length}
		<p class="count">
			{rows.length}
			model{rows.length === 1 ? '' : 's'}, {activeCount} of them listed publicly. Availability is the
			share of the last 30 days' requests that got an answer; a model with none reads as not measured
			rather than as available.
		</p>

		<Table caption="Model catalogue" hideCaption>
			<thead>
				<tr>
					<th>Model</th>
					<th>Provider</th>
					<th data-numeric>Context</th>
					<th data-numeric>Order</th>
					<th data-numeric>Availability</th>
					<th>Status</th>
					{#if isAdmin}
						<!--
							Conditional alongside its cells: a header kept for a role that has no cells
							under it leaves the table one column short on every row.
						-->
						<th><span class="visually-hidden">Actions</span></th>
					{/if}
				</tr>
			</thead>
			<tbody>
				{#each rows as row (row.slug)}
					<tr>
						<td>
							{row.displayName}
							<span class="slug">{row.slug}</span>
							{#if !row.hasDoc}
								<!-- An undescribed model still lists; it just has nothing to read. -->
								<Badge tone="warning">No description</Badge>
							{/if}
						</td>
						<td>{row.provider}</td>
						<td data-numeric>
							{row.contextLength ? `${(row.contextLength / 1000).toLocaleString('en-US')}K` : '—'}
						</td>
						<td data-numeric>{row.sortOrder}</td>
						<td data-numeric>
							{#if row.uptime === null}
								<Badge>Not measured</Badge>
							{:else}
								{percent(row.uptime)}
								<span class="samples">{row.samples} check{row.samples === 1 ? '' : 's'}</span>
							{/if}
						</td>
						<td>
							<Badge tone={row.isActive ? 'success' : 'neutral'}>
								{row.isActive ? 'Active' : 'Inactive'}
							</Badge>
							{#if !row.isAvailable}
								<Badge tone="danger">Unavailable</Badge>
							{/if}
						</td>
						{#if isAdmin}
							<td>
								<div class="actions">
									<ModelToggleRow
										slug={row.slug}
										displayName={row.displayName}
										isActive={row.isActive}
										isAvailable={row.isAvailable}
									/>
									<Button size="sm" variant="ghost" href="/admin/models/{row.slug}/edit">
										Edit<span class="visually-hidden"> {row.displayName}</span>
									</Button>
								</div>
							</td>
						{/if}
					</tr>
				{/each}
			</tbody>
		</Table>
	{/if}
</svelte:boundary>

<style>
	h1 {
		margin-bottom: var(--space-3);
	}

	.lede {
		max-width: var(--measure);
		color: var(--muted);
		margin-bottom: var(--space-4);
	}

	.note {
		max-width: var(--measure);
		margin-bottom: var(--space-5);
		padding-bottom: var(--space-4);
		border-bottom: 1px solid var(--line);
		font-size: var(--text-sm);
	}

	code {
		font-family: var(--font-mono);
		font-size: 0.875em;
	}

	.count {
		max-width: var(--measure);
		margin-bottom: var(--space-3);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.empty {
		max-width: var(--measure);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.slug {
		display: block;
		font-family: var(--font-mono);
		font-size: var(--text-xs);
		color: var(--muted);
	}

	.samples {
		display: block;
		font-size: var(--text-xs);
		color: var(--muted);
	}

	.actions {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		justify-content: flex-end;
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
