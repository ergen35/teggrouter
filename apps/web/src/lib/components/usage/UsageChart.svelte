<script lang="ts">
	import { BarChart } from 'layerchart';
	import { formatDate } from '#lib/utils/dates';
	import type { UsageDay } from '#lib/remote/usage.remote';

	/** Short enough for a crowded axis, still unambiguous: `19 Aug`, never `8/19`. */
	const AXIS_DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

	type Props = { daily: UsageDay[] };

	let { daily }: Props = $props();

	/*
	 * Local midnight for the same calendar day, not `new Date('2026-09-17')` — that parses as
	 * UTC midnight, and a reader west of UTC would see every bar labelled with the day before.
	 * The buckets themselves are UTC, which the page says in words.
	 */
	function localDay(iso: string): Date {
		const [y, m, d] = iso.split('-').map(Number);
		return new Date(y, m - 1, d);
	}

	/*
	 * The one place a credit amount legitimately becomes a JS number: this value ends up as a
	 * pixel height, never as a total anyone reads or reconciles. Every figure in the summary
	 * and the table stays a string.
	 */
	const series = $derived(
		daily.map((entry) => ({
			date: localDay(entry.day),
			credits: Number(entry.credits),
			requests: entry.requests
		}))
	);
</script>

<figure>
	<figcaption>Credits spent per day. Days start at 00:00 UTC.</figcaption>
	<BarChart
		data={series}
		x="date"
		y="credits"
		height={220}
		props={{
			/*
			 * The axis is spelled the way every other date in the app is spelled. LayerChart's
			 * default gives `8/19`, which reads as 8 September to most of the world — the exact
			 * ambiguity `formatDate` exists to avoid.
			 */
			xAxis: {
				format: (value: Date) => AXIS_DAY.format(value),
				/*
				 * Measures each label and drops the ones that would overlap. Without it, ninety
				 * days of `19 Aug` labels print on top of each other — legible dates arranged
				 * into an illegible strip, which is worse than the ambiguous default.
				 */
				tickOcclusion: { padding: 8 }
			},
			yAxis: { format: 'metric' },
			tooltip: { header: { format: (value: Date) => formatDate(value) } }
		}}
	/>
</figure>

<style>
	figure {
		margin: 0 0 var(--space-6);
	}

	figcaption {
		color: var(--muted);
		font-size: var(--text-sm);
		margin-bottom: var(--space-3);
	}
</style>
