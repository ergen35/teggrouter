<script lang="ts">
	import { error } from '@sveltejs/kit';
	import ConfigSnippet from '#lib/components/integrations/ConfigSnippet.svelte';
	import { findIntegration, integrations } from '#lib/config/integrations';

	let { params } = $props();

	// Thrown during derivation rather than in markup: `<svelte:head>` cannot sit inside a
	// block, and an unknown tool is a 404 rather than a page with an empty title.
	const tool = $derived.by(() => {
		const found = findIntegration(params.tool);
		if (!found) error(404, 'No guide for that tool');
		return found;
	});
	const index = $derived(integrations.findIndex((i) => i.slug === params.tool));
	const nextTool = $derived(index >= 0 ? integrations[index + 1] : undefined);
</script>

<svelte:head>
	<title>{tool.name} — teggrouter integration guide</title>
	<meta name="description" content={tool.summary} />
</svelte:head>

<div class="page">
	<nav class="back"><a href="/docs/integrations">← All guides</a></nav>

	<h1>{tool.name}</h1>
	<p class="lead">{tool.summary}</p>

	<p class="prereq">
		You need a key first — create one under <a href="/api-keys">API keys</a>. It is shown once.
	</p>

	<ol>
		{#each tool.steps as step (step.title)}
			<li>
				<h2>{step.title}</h2>
				<p>{step.body}</p>
				{#if step.snippet}
					<ConfigSnippet code={step.snippet} language={step.language} />
				{/if}
			</li>
		{/each}
	</ol>

	<section class="verify">
		<h2>{tool.verify.title}</h2>
		<p>{tool.verify.body}</p>
		{#if tool.verify.snippet}
			<ConfigSnippet code={tool.verify.snippet} language={tool.verify.language} />
		{/if}
	</section>

	{#if nextTool}
		<nav class="next">
			<a href="/docs/integrations/{nextTool.slug}">Next: {nextTool.name} →</a>
		</nav>
	{/if}
</div>

<style>
	.page {
		max-width: var(--page-max);
		margin: 0 auto;
		padding: var(--space-6) var(--space-4) var(--space-8);
	}

	.back a,
	.next a {
		color: var(--muted);
		font-size: var(--text-sm);
		text-decoration: none;
	}

	.back a:hover,
	.next a:hover {
		color: var(--text);
	}

	h1 {
		margin: var(--space-5) 0 var(--space-3);
	}

	.lead,
	.prereq {
		color: var(--muted);
		max-width: var(--measure);
	}

	.prereq {
		font-size: var(--text-sm);
		border-top: 1px solid var(--line);
		padding-top: var(--space-4);
		margin-top: var(--space-5);
	}

	ol {
		list-style: none;
		counter-reset: step;
		margin: var(--space-6) 0;
		padding: 0;
		max-width: var(--measure);
	}

	li {
		counter-increment: step;
		margin-bottom: var(--space-6);
	}

	/* The numbers are load-bearing: these steps only work in order. */
	h2::before {
		content: counter(step) '. ';
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-2);
	}

	li p,
	.verify p {
		color: var(--muted);
		margin: 0;
	}

	.verify {
		max-width: var(--measure);
		border-top: 1px solid var(--line);
		padding-top: var(--space-5);
		margin-bottom: var(--space-6);
	}

	/* The verify block is not part of the numbered sequence. */
	.verify h2::before {
		content: none;
	}
</style>
