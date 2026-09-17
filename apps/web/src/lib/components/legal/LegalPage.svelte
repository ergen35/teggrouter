<script lang="ts">
	import type { Snippet } from 'svelte';
	import { AlertTriangle } from 'lucide-svelte';

	type Props = {
		title: string;
		updated: string;
		/** Set to false once a lawyer has actually read the page. */
		draft?: boolean;
		children: Snippet;
	};

	let { title, updated, draft = true, children }: Props = $props();
</script>

<article>
	<h1>{title}</h1>
	<p class="updated">Last updated {updated}</p>

	{#if draft}
		<!--
			Visible rather than a code comment: this text is written to be read as binding, and
			nobody outside the repository would otherwise know it has not been reviewed.
		-->
		<aside role="note">
			<AlertTriangle size={16} aria-hidden="true" />
			<p>
				<strong>Draft — not reviewed by counsel.</strong> This page states what teggrouter actually does,
				but it has not been checked by a lawyer. Do not rely on it as legal advice, and remove this notice
				only after a review.
			</p>
		</aside>
	{/if}

	<div class="prose">{@render children()}</div>
</article>

<style>
	article {
		max-width: var(--page-max);
		margin: 0 auto;
		padding: var(--space-7) var(--space-4) 0;
	}

	.updated {
		margin-top: var(--space-2);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	aside {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		max-width: var(--measure);
		margin: var(--space-5) 0;
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in oklch, var(--warning) 40%, var(--line));
		border-radius: var(--radius-md);
		color: var(--warning);
		font-size: var(--text-sm);
	}

	aside p {
		margin: 0;
	}

	.prose {
		max-width: var(--measure);
		padding-bottom: var(--space-8);
	}

	.prose :global(h2) {
		font-size: var(--text-md);
		margin-top: var(--space-7);
		margin-bottom: var(--space-3);
	}

	.prose :global(p),
	.prose :global(li) {
		color: var(--muted);
	}

	.prose :global(ul) {
		padding-left: var(--space-5);
		margin-bottom: var(--space-4);
	}

	.prose :global(li) {
		margin-bottom: var(--space-2);
	}

	.prose :global(a) {
		color: var(--text);
	}
</style>
