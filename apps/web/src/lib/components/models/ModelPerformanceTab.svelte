<script lang="ts">
	type Props = { median: number | null; p95: number | null; samples: number };

	let { median, p95, samples }: Props = $props();
</script>

{#if samples === 0}
	<p class="empty">
		No timings yet. These come from real requests to this model, so they appear once someone has
		actually called it.
	</p>
{:else}
	<p class="note">
		Measured on real requests over the last 30 days, not a synthetic probe — which is also why it
		moves with what people actually send.
	</p>

	<dl>
		<div>
			<dt>Median</dt>
			<dd>{median} ms</dd>
		</div>
		<div>
			<dt>95th percentile</dt>
			<dd>{p95} ms</dd>
		</div>
		<div>
			<dt>Samples</dt>
			<dd>{samples.toLocaleString('en-US')}</dd>
		</div>
	</dl>
{/if}

<style>
	.note,
	.empty {
		color: var(--muted);
	}

	dl {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-7);
		margin: var(--space-5) 0 0;
	}

	dt {
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
		margin-bottom: var(--space-1);
	}

	dd {
		margin: 0;
		font-size: var(--text-lg);
		font-variant-numeric: tabular-nums;
	}
</style>
