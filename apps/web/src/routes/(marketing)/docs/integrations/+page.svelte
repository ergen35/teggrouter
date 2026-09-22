<script lang="ts">
	import { API_BASE_URL } from '$app/env/public';
	import { integrations } from '#lib/config/integrations';

	const priority = integrations.filter((i) => i.priority);
	const others = integrations.filter((i) => !i.priority);
</script>

<svelte:head>
	<title>Integration guides — teggrouter</title>
	<meta
		name="description"
		content="How to point Codex, Cursor, Zed and other editors at the teggrouter API."
	/>
</svelte:head>

<div class="page">
	<h1>Integration guides</h1>
	<p class="lead">
		Anything that speaks the OpenAI API and lets you change the base URL will work. These are the
		ones we have written up.
	</p>

	<ul>
		{#each [...priority, ...others] as tool (tool.slug)}
			<li>
				<a href="/docs/integrations/{tool.slug}">{tool.name}</a>
				<p>{tool.summary}</p>
			</li>
		{/each}
	</ul>

	<p class="other">
		Using something else? The two things you need are the base URL
		<code>{API_BASE_URL}</code> and a key from
		<a href="/api-keys">your API keys</a>.
	</p>
</div>

<style>
	.page {
		max-width: var(--page-max);
		margin: 0 auto;
		padding: var(--space-7) var(--space-4) var(--space-8);
	}

	.lead {
		margin-top: var(--space-4);
		color: var(--muted);
		max-width: var(--measure);
	}

	ul {
		list-style: none;
		margin: var(--space-6) 0;
		padding: 0;
		max-width: var(--measure);
	}

	li {
		border-top: 1px solid var(--line);
		padding: var(--space-4) 0;
	}

	li a {
		font-weight: 500;
		color: var(--text);
		text-decoration: none;
	}

	li a:hover {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}

	li p {
		margin: var(--space-1) 0 0;
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.other {
		color: var(--muted);
		font-size: var(--text-sm);
		max-width: var(--measure);
	}
</style>
