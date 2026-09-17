<script lang="ts">
	import { BarChart } from 'layerchart';
	import Decimal from 'decimal.js';
	import { formatCredits } from '#lib/utils/credits';
	import type { ModelSpend } from '#lib/remote/admin-metrics.remote';

	type Props = { rows: ModelSpend[] };

	let { rows }: Props = $props();

	/* The left gutter is a fixed pixel width, so the labels have to be a fixed maximum length. */
	const shorten = (name: string) => (name.length > 24 ? `${name.slice(0, 23)}…` : name);

	/*
	 * Summed on Decimal, not on numbers: this decides whether a chart is drawn at all, and a
	 * float sum of six-decimal credits can round a real total to zero — which would swap the
	 * chart for the "nothing was metered" fallback, a false statement about the data.
	 */
	const totalCredits = $derived(
		rows.reduce((sum, row) => sum.plus(new Decimal(row.credits)), new Decimal(0))
	);

	/*
	 * Bands are keyed on `model`, the value the query groups by and therefore the only field
	 * guaranteed distinct. Keyed on the display name instead, two bars merge into one whenever
	 * two catalogue rows share a name — `models.display_name` has no unique constraint — or
	 * whenever two names survive `shorten` with the same prefix, and a model disappears from a
	 * chart whose note says it shows the top twelve.
	 *
	 * `credits` is the one place a credit amount legitimately becomes a JS number: it ends up as
	 * a bar length, never as a total anyone reads or reconciles. Every figure in the tooltip and
	 * the list below stays a string.
	 */
	const series = $derived(rows.map((row) => ({ model: row.model, credits: Number(row.credits) })));

	/** The axis gets the name shortened to fit the gutter; the tooltip gets it whole. */
	const names = $derived(new Map(rows.map((row) => [row.model, row.displayName])));
</script>

<!--
	The same rows in words. A bar chart says nothing to a screen reader, and the exact amounts are
	otherwise reachable only by pointing at a bar.
-->
{#snippet breakdown(withCredits: boolean)}
	<ul>
		{#each rows as row (row.model)}
			<li>
				<span class="name">{row.displayName}</span>
				{#if withCredits}<span class="credits">{formatCredits(row.credits)} credits</span>{/if}
				<span class="count">{row.requests.toLocaleString('en-US')} requests</span>
			</li>
		{/each}
	</ul>
{/snippet}

{#if rows.length === 0}
	<p class="empty">No requests in this range, so there is nothing to break down by model.</p>
{:else if totalCredits.isZero()}
	<!-- A bar chart of twelve zeros is a picture of nothing, so none is drawn. -->
	<p class="empty">
		No request in this range carried a cost from the provider, so there is nothing to compare by
		credits. These models were called anyway:
	</p>
	{@render breakdown(false)}
{:else}
	<figure>
		<figcaption>Credits spent per model in this range.</figcaption>
		<!--
			Rows arrive sorted descending and LayerChart lays a band scale out in array order, so
			the biggest bar is at the top. Re-sorting here would undo the query's tie-break.

			No `tickOcclusion`, unlike `UsageChart`: one label per bar on its own row cannot
			collide, and the query caps the list at twelve. The left `padding` is what gives the
			labels room, and `shorten` is what keeps that number honest.
		-->
		<BarChart
			data={series}
			orientation="horizontal"
			x="credits"
			y="model"
			height={Math.max(180, series.length * 34 + 48)}
			padding={{ left: 160, bottom: 28 }}
			props={{
				xAxis: { format: 'metric' },
				yAxis: { format: (value: string) => shorten(names.get(value) ?? value) },
				tooltip: { header: { format: (value: string) => names.get(value) ?? value } }
			}}
		/>
		{@render breakdown(true)}
	</figure>
{/if}

<style>
	figure {
		margin: 0 0 var(--space-6);
	}

	figcaption {
		color: var(--muted);
		font-size: var(--text-sm);
		margin-bottom: var(--space-3);
	}

	.empty {
		color: var(--muted);
		font-size: var(--text-sm);
		max-width: var(--measure);
	}

	ul {
		list-style: none;
		/* No bottom margin: what follows is a heading that brings its own space above it. */
		margin: var(--space-3) 0 0;
		padding: 0;
	}

	li {
		display: flex;
		align-items: baseline;
		gap: var(--space-4);
		max-width: 32rem;
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--line);
	}

	.name {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.credits {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.count {
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
</style>
