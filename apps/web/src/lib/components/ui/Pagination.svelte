<script lang="ts">
	import { ChevronLeft, ChevronRight } from 'lucide-svelte';

	type Props = {
		page: number;
		pageCount: number;
		/** Called with the requested page; the caller owns the navigation. */
		onchange: (page: number) => void;
	};

	let { page, pageCount, onchange }: Props = $props();

	/** Shows the ends, the neighbours, and a gap for whatever is skipped. */
	const pages = $derived.by(() => {
		if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);
		const around = [page - 1, page, page + 1].filter((p) => p > 1 && p < pageCount);
		const shown = [1, ...around, pageCount];
		return shown.flatMap((p, i) => (i > 0 && p - shown[i - 1] > 1 ? ['gap' as const, p] : [p]));
	});
</script>

{#if pageCount > 1}
	<nav class="pagination" aria-label="Pagination">
		<button
			type="button"
			disabled={page <= 1}
			aria-label="Previous page"
			onclick={() => onchange(page - 1)}
		>
			<ChevronLeft size={16} aria-hidden="true" />
		</button>

		{#each pages as entry, i (i)}
			{#if entry === 'gap'}
				<span class="gap" aria-hidden="true">…</span>
			{:else}
				<button
					type="button"
					class:current={entry === page}
					aria-current={entry === page ? 'page' : undefined}
					aria-label="Page {entry}"
					onclick={() => onchange(entry)}
				>
					{entry}
				</button>
			{/if}
		{/each}

		<button
			type="button"
			disabled={page >= pageCount}
			aria-label="Next page"
			onclick={() => onchange(page + 1)}
		>
			<ChevronRight size={16} aria-hidden="true" />
		</button>
	</nav>
{/if}

<style>
	.pagination {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}

	button {
		min-width: 2rem;
		height: 2rem;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding-inline: var(--space-2);
		background: none;
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
		color: var(--muted);
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
		cursor: pointer;
	}

	button:hover:not(:disabled) {
		color: var(--text);
		background: var(--surface);
	}

	.current {
		color: var(--text);
		border-color: var(--line);
		font-weight: 500;
	}

	button:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}

	.gap {
		padding-inline: var(--space-1);
		color: var(--muted);
	}
</style>
