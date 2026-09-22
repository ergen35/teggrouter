<script lang="ts">
	import { API_BASE_URL } from '$app/env/public';
	import Button from '#lib/components/ui/Button.svelte';
</script>

<svelte:head><title>Dashboard — teggrouter</title></svelte:head>

<h1>Dashboard</h1>

<!--
	An honest empty state rather than a decorated one: this account has no balance, no key and
	no usage yet, and inventing figures to fill the space would be the first lie the product
	tells.
-->
<section>
	<h2>Get started</h2>
	<ol>
		<li>
			<p>Buy credits. Requests are billed against them; there is no subscription.</p>
			<Button variant="primary" href="/credits/buy">Buy credits</Button>
		</li>
		<li>
			<p>Create an API key. You will see it once, so copy it somewhere safe.</p>
			<Button href="/api-keys">Create a key</Button>
		</li>
		<li>
			<p>
				Point your editor at <code>{API_BASE_URL}</code> and paste the key.
			</p>
			<Button href="/docs/integrations">Integration guides</Button>
		</li>
	</ol>
</section>

<style>
	h1 {
		margin-bottom: var(--space-6);
	}

	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-4);
	}

	ol {
		list-style: none;
		counter-reset: step;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-5);
		max-width: 34rem;
	}

	li {
		counter-increment: step;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
		border-top: 1px solid var(--line);
		padding-top: var(--space-4);
	}

	/*
	 * The number is information here — these steps are in order and cannot be done out of it —
	 * which is the only condition under which a numbered sequence earns its numerals.
	 */
	li p::before {
		content: counter(step) '. ';
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	li p {
		margin: 0;
	}
</style>
