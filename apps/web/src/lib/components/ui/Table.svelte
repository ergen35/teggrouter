<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		/** Describes the table for screen readers; rendered visually unless `hideCaption`. */
		caption: string;
		hideCaption?: boolean;
		children: Snippet;
	};

	let { caption, hideCaption = false, children }: Props = $props();
</script>

<!--
	Consumers write plain `<thead>/<tr>/<td>`: the semantics stay native, so row and column
	announcement, sort semantics and keyboard behaviour come for free rather than being
	reimplemented on divs.
-->
<div class="scroll">
	<table>
		<caption class:visually-hidden={hideCaption}>{caption}</caption>
		{@render children()}
	</table>
</div>

<style>
	.scroll {
		overflow-x: auto;
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--text-base);
	}

	caption {
		text-align: left;
		color: var(--muted);
		font-size: var(--text-sm);
		padding-bottom: var(--space-3);
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	table :global(th) {
		text-align: left;
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
		padding: var(--space-2) var(--space-3);
		border-bottom: 1px solid var(--line);
		white-space: nowrap;
	}

	table :global(td) {
		padding: var(--space-3);
		border-bottom: 1px solid var(--line);
		vertical-align: baseline;
	}

	/* Hairlines separate rows; the last one would otherwise draw a floor under nothing. */
	table :global(tbody tr:last-child td) {
		border-bottom: 0;
	}

	table :global(tbody tr:hover td) {
		background: var(--surface);
	}

	/* Figures are compared down the column, so they align right and share one glyph width. */
	table :global(td[data-numeric]),
	table :global(th[data-numeric]) {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	table :global(td[data-mono]) {
		font-family: var(--font-mono);
		font-size: var(--text-sm);
	}
</style>
