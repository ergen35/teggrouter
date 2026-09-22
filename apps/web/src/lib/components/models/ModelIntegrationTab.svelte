<script lang="ts">
	import { API_BASE_URL } from '$app/env/public';

	type Props = { slug: string; notes: string | null };

	let { slug, notes }: Props = $props();
</script>

<p>Point your editor at the teggrouter endpoint and name this model.</p>

<dl>
	<div>
		<dt>Base URL</dt>
		<dd><code>{API_BASE_URL}</code></dd>
	</div>
	<div>
		<dt>Model</dt>
		<dd><code>{slug}</code></dd>
	</div>
	<div>
		<dt>API key</dt>
		<dd>The key you created under <a href="/api-keys">API keys</a></dd>
	</div>
</dl>

{#if notes}
	<p class="notes">{notes}</p>
{/if}

<p class="guides">Step-by-step setup: <a href="/docs/integrations">integration guides</a>.</p>

<style>
	p {
		color: var(--muted);
	}

	dl {
		display: grid;
		gap: var(--space-3);
		margin: var(--space-4) 0;
		max-width: 34rem;
	}

	div {
		display: grid;
		grid-template-columns: 8rem minmax(0, 1fr);
		gap: var(--space-3);
		align-items: baseline;
		border-top: 1px solid var(--line);
		padding-top: var(--space-3);
	}

	dt {
		font-size: var(--text-sm);
		color: var(--muted);
	}

	dd {
		margin: 0;
		word-break: break-all;
	}

	.notes {
		font-size: var(--text-sm);
	}

	.guides {
		font-size: var(--text-sm);
	}
</style>
