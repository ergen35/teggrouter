<script lang="ts">
	import Table from '#lib/components/ui/Table.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import { FAMILY_LABELS, MODEL_FAMILIES, type ModelFamily } from '@teggrouter/shared';
	import { listModels } from '#lib/remote/models.remote';

	let search = $state('');
	let family = $state('');

	function match(model: { displayName: string; provider: string; family: string }, term: string) {
		if (family && model.family !== family) return false;
		const q = term.trim().toLowerCase();
		if (!q) return true;
		return `${model.displayName} ${model.provider}`.toLowerCase().includes(q);
	}

	const percent = (ratio: number | null) =>
		ratio === null ? '—' : `${(ratio * 100).toFixed(ratio > 0.999 ? 2 : 1)}%`;
</script>

<svelte:head>
	<title>Models — teggrouter</title>
	<meta
		name="description"
		content="Every model available through the teggrouter API, with context length, pricing and measured availability."
	/>
</svelte:head>

<div class="page">
	<header>
		<h1>Models</h1>
		<p>
			Everything available through the API. Prices are in credits; availability is measured over the
			last 30 days.
		</p>
	</header>

	<div class="filters">
		<label class="search">
			<span class="visually-hidden">Search models</span>
			<input type="search" placeholder="Search by name or provider" bind:value={search} />
		</label>

		<label class="family-filter">
			<span class="visually-hidden">Filter by family</span>
			<select bind:value={family}>
				<option value="">All families</option>
				{#each MODEL_FAMILIES as candidate (candidate)}
					<option value={candidate}>{FAMILY_LABELS[candidate as ModelFamily]}</option>
				{/each}
			</select>
		</label>
	</div>

	{#await listModels() then models}
		{@const shown = models.filter((m) => match(m, search))}

		{#if shown.length === 0}
			<p class="empty">
				{models.length === 0
					? 'The catalogue is empty. Models appear here once they are configured on the proxy.'
					: `No model matches this filter.`}
			</p>
		{:else}
			<Table caption="Models available through the API" hideCaption>
				<thead>
					<tr>
						<th>Model</th>
						<th>Family</th>
						<th data-numeric>Context</th>
						<th data-numeric>Uptime</th>
					</tr>
				</thead>
				<tbody>
					{#each shown as model (model.slug)}
						<tr>
							<td>
								<a href="/models/{model.slug}">{model.displayName}</a>
								<span class="provider">{model.provider}</span>
								{#if !model.isAvailable}
									<Badge tone="danger">Unavailable</Badge>
								{/if}
							</td>
							<td><Badge>{FAMILY_LABELS[model.family as ModelFamily]}</Badge></td>
							<td data-numeric>
								{model.contextLength
									? `${(model.contextLength / 1000).toLocaleString('en-US')}K`
									: '—'}
							</td>
							<td data-numeric>
								{#if model.uptime === null}
									<Badge>Not measured</Badge>
								{:else}
									{percent(model.uptime)}
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</Table>

			<p class="pricing-note">
				Every model bills on the same tier grid — <a href="/pricing">see how a request is priced</a
				>.
			</p>
		{/if}
	{/await}
</div>

<style>
	.page {
		max-width: var(--page-max);
		margin: 0 auto;
		padding: var(--space-7) var(--space-4) 0;
	}

	header {
		margin-bottom: var(--space-5);
	}

	header p {
		margin-top: var(--space-3);
		color: var(--muted);
	}

	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		margin-bottom: var(--space-5);
	}

	.search input,
	.family-filter select {
		height: 2.375rem;
		padding-inline: var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
	}

	.search input {
		width: min(22rem, 100%);
	}

	.family-filter select {
		width: min(12rem, 100%);
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}

	.empty {
		color: var(--muted);
		padding: var(--space-6) 0;
	}

	td a {
		color: var(--text);
		font-weight: 500;
		text-decoration: none;
	}

	td a:hover {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}

	.provider {
		display: block;
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.pricing-note {
		margin-top: var(--space-4);
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
