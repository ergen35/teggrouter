<script lang="ts">
	import Badge from '#lib/components/ui/Badge.svelte';
	import { API_BASE_URL } from '$app/env/public';
	import {
		API_SURFACE_LABELS,
		API_SURFACE_PATHS,
		FAMILY_NATIVE_SURFACE,
		type ApiSurface,
		type ModelFamily
	} from '@teggrouter/shared';

	type Props = { slug: string; family: string; apiSurfaces: string[]; notes: string | null };

	let { slug, family, apiSurfaces, notes }: Props = $props();

	const nativeSurface = $derived(FAMILY_NATIVE_SURFACE[family as ModelFamily]);
</script>

<p>Point your editor at whichever endpoint it speaks, and name this model.</p>

<dl>
	<div>
		<dt>Model</dt>
		<dd><code>{slug}</code></dd>
	</div>
	<div>
		<dt>API key</dt>
		<dd>The key you created under <a href="/api-keys">API keys</a></dd>
	</div>
</dl>

<h3>Endpoints</h3>
<p class="lede">
	LiteLLM translates between all three, so this model answers on any surface it lists below —
	"native" marks the one its own upstream speaks, which costs no translation.
</p>

<ul class="surfaces">
	{#each apiSurfaces as surface (surface)}
		<li>
			<code>{API_BASE_URL}{API_SURFACE_PATHS[surface as ApiSurface]}</code>
			<span class="label">
				{API_SURFACE_LABELS[surface as ApiSurface]}
				{#if surface === nativeSurface}
					<Badge tone="success">Native</Badge>
				{/if}
			</span>
		</li>
	{/each}
</ul>

{#if notes}
	<p class="notes">{notes}</p>
{/if}

<p class="guides">Step-by-step setup: <a href="/docs/integrations">integration guides</a>.</p>

<style>
	p {
		color: var(--muted);
	}

	h3 {
		margin: var(--space-5) 0 var(--space-1);
		font-size: var(--text-sm);
		color: var(--text);
	}

	.lede {
		font-size: var(--text-sm);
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

	.surfaces {
		list-style: none;
		margin: var(--space-3) 0;
		padding: 0;
		max-width: 34rem;
	}

	.surfaces li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		border-top: 1px solid var(--line);
		padding: var(--space-3) 0;
	}

	.surfaces code {
		word-break: break-all;
	}

	.label {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-sm);
		color: var(--muted);
		white-space: nowrap;
	}

	.notes {
		font-size: var(--text-sm);
	}

	.guides {
		font-size: var(--text-sm);
	}
</style>
