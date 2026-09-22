<script lang="ts">
	type Day = { day: string; ratio: number | null };

	type Props = { days: Day[] };

	let { days }: Props = $props();

	const measured = $derived(days.filter((d) => d.ratio !== null));
	const overall = $derived(
		measured.length === 0
			? null
			: measured.reduce((sum, d) => sum + (d.ratio ?? 0), 0) / measured.length
	);

	const tone = (ratio: number | null) =>
		ratio === null ? 'none' : ratio >= 0.995 ? 'good' : ratio >= 0.97 ? 'fair' : 'bad';

	const label = (d: Day) =>
		d.ratio === null
			? `${d.day}: not measured`
			: `${d.day}: ${(d.ratio * 100).toFixed(1)}% available`;
</script>

{#if measured.length === 0}
	<p class="empty">
		No requests have reached this model yet. This is measured from real traffic, not a synthetic
		probe, so the strip fills in as it gets used.
	</p>
{:else}
	<!-- The one sentence the strip proves, above the strip. -->
	<p class="summary">
		Answered <strong>{((overall ?? 0) * 100).toFixed(2)}%</strong> of real requests over the last
		{measured.length} days.
	</p>

	<div
		class="strip"
		role="img"
		aria-label="Daily availability over the last {measured.length} days"
	>
		{#each days as day (day.day)}
			<span class="bar {tone(day.ratio)}" title={label(day)}></span>
		{/each}
	</div>

	<div class="axis">
		<span>{days[0]?.day}</span>
		<span>{days.at(-1)?.day}</span>
	</div>
{/if}

<style>
	.summary,
	.empty {
		color: var(--muted);
	}

	.strip {
		display: flex;
		gap: 2px;
		height: 2.5rem;
		margin-bottom: var(--space-2);
	}

	.bar {
		flex: 1;
		min-width: 3px;
		border-radius: 1px;
		background: var(--line);
	}

	.good {
		background: var(--success);
	}
	.fair {
		background: var(--warning);
	}
	.bad {
		background: var(--danger);
	}
	/* Unmeasured days stay the neutral rule colour: absence of data is not an outage. */
	.none {
		background: var(--line);
	}

	.axis {
		display: flex;
		justify-content: space-between;
		font-size: var(--text-xs);
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
</style>
