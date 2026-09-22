<script lang="ts">
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import ModelPricingTab from '#lib/components/models/ModelPricingTab.svelte';
	import ModelUptimeTab from '#lib/components/models/ModelUptimeTab.svelte';
	import ModelPerformanceTab from '#lib/components/models/ModelPerformanceTab.svelte';
	import ModelIntegrationTab from '#lib/components/models/ModelIntegrationTab.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import { getModel, getModelPerformance, getModelUptime } from '#lib/remote/models.remote';
	import { getSaleGrid } from '#lib/remote/pricing.remote';

	type Props = { slug: string };

	let { slug }: Props = $props();

	const data = $derived(await getModel(slug));
	const model = $derived(data.model);
	const doc = $derived(data.doc);
	// Fetched at the top level, not inside the Pricing snippet: this page awaits directly with
	// no `pending` boundary (§9 — a public, indexable route), so the grid arrives in the same
	// first response as the model itself rather than as a client-only gap in the tab content.
	const grid = $derived(await getSaleGrid());
</script>

<svelte:head>
	<title>{model.displayName} — teggrouter</title>
	<meta
		name="description"
		content={model.description ?? `${model.displayName} through the teggrouter API.`}
	/>
</svelte:head>

<div class="page">
	<nav class="back"><a href="/models">← All models</a></nav>

	<header>
		<h1>{model.displayName}</h1>
		<p class="provider">
			{model.provider}
			{#if !model.isAvailable}
				<Badge tone="danger">Unavailable</Badge>
			{/if}
		</p>
		{#if model.contextLength}
			<p class="context">
				{(model.contextLength / 1000).toLocaleString('en-US')}K token context
			</p>
		{/if}
		{#if !model.isAvailable}
			<p class="unavailable">
				Marked down by staff — requests to this model are likely to fail right now.
			</p>
		{/if}
	</header>

	{#if doc}
		<!--
			The one place raw HTML is injected. It comes from `render-model-doc`, which runs
			the markdown through rehype-sanitize on the server; three tests assert that script
			tags, event handlers and `javascript:` URLs do not survive it, and the raw markdown
			never reaches the browser.
		-->
		<!-- eslint-disable-next-line svelte/no-at-html-tags -->
		<div class="doc">{@html doc.html}</div>
	{/if}

	{#snippet pricing()}
		<ModelPricingTab
			pricingNote={model.pricingNote}
			docUrl={model.docUrl}
			saleTiers={grid.saleTiers}
		/>
	{/snippet}

	{#snippet uptime()}
		{#await getModelUptime(slug) then days}
			<ModelUptimeTab {days} />
		{/await}
	{/snippet}

	{#snippet performance()}
		{#await getModelPerformance(slug) then stats}
			<ModelPerformanceTab {...stats} />
		{/await}
	{/snippet}

	{#snippet integration()}
		<ModelIntegrationTab
			slug={model.slug}
			family={model.family}
			apiSurfaces={model.apiSurfaces}
			notes={model.codingToolIntegrationNotes}
		/>
	{/snippet}

	<Tabs
		name="model"
		items={[
			{ id: 'pricing', label: 'Pricing', content: pricing },
			{ id: 'uptime', label: 'Uptime', content: uptime },
			{ id: 'performance', label: 'Performance', content: performance },
			{ id: 'integration', label: 'Integration', content: integration }
		]}
	/>
</div>

<style>
	.page {
		max-width: var(--page-max);
		margin: 0 auto;
		padding: var(--space-6) var(--space-4) 0;
	}

	.back a {
		color: var(--muted);
		font-size: var(--text-sm);
		text-decoration: none;
	}

	.back a:hover {
		color: var(--text);
	}

	header {
		margin: var(--space-5) 0 var(--space-6);
	}

	.provider {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: var(--space-2) 0 0;
		color: var(--muted);
	}

	.context {
		margin: var(--space-1) 0 0;
		font-family: var(--font-mono);
		font-size: var(--text-sm);
		color: var(--muted);
	}

	.unavailable {
		margin: var(--space-2) 0 0;
		color: var(--danger);
		font-size: var(--text-sm);
	}

	.doc {
		max-width: var(--measure);
		margin-bottom: var(--space-7);
	}

	.doc :global(h2) {
		font-size: var(--text-md);
		margin-top: var(--space-6);
		margin-bottom: var(--space-2);
	}

	.doc :global(p),
	.doc :global(li) {
		color: var(--muted);
	}

	.doc :global(code) {
		padding: 0.1em 0.3em;
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		font-size: 0.875em;
	}
</style>
