<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		/** `neutral` is the default; the others carry meaning and should stay rare. */
		tone?: 'neutral' | 'success' | 'warning' | 'danger';
		children: Snippet;
	};

	let { tone = 'neutral', children }: Props = $props();
</script>

<span class="badge {tone}">{@render children()}</span>

<style>
	.badge {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		padding: 0.125rem var(--space-2);
		border: 1px solid;
		border-radius: var(--radius-sm);
		font-size: var(--text-xs);
		font-weight: 500;
		line-height: 1.5;
		white-space: nowrap;
	}

	/*
	 * Colour is carried by the text and the hairline, not by a filled block: a status badge
	 * that shouts competes with the one action on the row that actually matters.
	 */
	.neutral {
		color: var(--muted);
		border-color: var(--line);
	}
	.success {
		color: var(--success);
		border-color: color-mix(in oklch, var(--success) 35%, transparent);
	}
	.warning {
		color: var(--warning);
		border-color: color-mix(in oklch, var(--warning) 35%, transparent);
	}
	.danger {
		color: var(--danger);
		border-color: color-mix(in oklch, var(--danger) 35%, transparent);
	}
</style>
