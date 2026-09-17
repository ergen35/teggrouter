<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import UsageChart from '#lib/components/usage/UsageChart.svelte';
	import UsageFilterBar from '#lib/components/usage/UsageFilterBar.svelte';
	import UsageSummary from '#lib/components/usage/UsageSummary.svelte';
	import UsageTable from '#lib/components/usage/UsageTable.svelte';
	import { getUsage, getUsedModels } from '#lib/remote/usage.remote';

	const isoDay = (d: Date) => d.toISOString().slice(0, 10);

	/* Thirty days: long enough to show a habit, short enough that the bars stay readable. */
	let to = $state(isoDay(new Date()));
	let from = $state(isoDay(new Date(Date.now() - 29 * 86_400_000)));
	let model = $state('');

	// Queries are keyed by their argument, so this is the whole of the refetch logic: change a
	// filter, the key changes, the report reloads. No effect, no manual invalidation.
	const filter = $derived({ from, to, ...(model ? { model } : {}) });
</script>

<svelte:head><title>Usage — teggrouter</title></svelte:head>

<h1>Usage</h1>

<p class="lede">
	Every request made with one of your keys, and what it cost. Figures here come from the provider's
	own accounting — teggrouter does not estimate a price per token.
</p>

<svelte:boundary>
	{#snippet pending()}
		<Skeleton height="3.5rem" label="Loading filters" />
	{/snippet}

	{#await getUsedModels() then options}
		<UsageFilterBar bind:from bind:to bind:model {options} />
	{/await}
</svelte:boundary>

<svelte:boundary>
	{#snippet pending()}
		<Skeleton height="16rem" label="Loading usage" />
	{/snippet}

	{#await getUsage(filter) then report}
		{#if report.summary.requests === 0}
			<!--
				No invented figures and no decorated chart of zeros: an empty range is a fact, and
				the useful response to it is the next step rather than a picture of nothing.
			-->
			<div class="empty">
				<p>No requests in this range.</p>
				<p class="hint">
					Usage appears here as soon as your key serves a request. If you have not sent one yet,
					create a key and point your editor at the API.
				</p>
				<div class="actions">
					<Button href="/api-keys">API keys</Button>
					<Button href="/docs/integrations">Integration guides</Button>
				</div>
			</div>
		{:else}
			<UsageSummary summary={report.summary} />
			<UsageChart daily={report.daily} />

			<h2>Recent requests</h2>
			<p class="note">
				The {report.rows.length} most recent request{report.rows.length === 1 ? '' : 's'} in this range,
				newest first.
			</p>
			<UsageTable rows={report.rows} />
		{/if}
	{/await}
</svelte:boundary>

<style>
	h1 {
		margin-bottom: var(--space-3);
	}

	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-2);
	}

	.lede {
		max-width: var(--measure);
		color: var(--muted);
		margin-bottom: var(--space-5);
	}

	.note {
		color: var(--muted);
		font-size: var(--text-sm);
		max-width: var(--measure);
	}

	.empty {
		max-width: var(--measure);
		padding: var(--space-6) 0;
	}

	.empty p {
		margin-bottom: var(--space-2);
	}

	.hint {
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.actions {
		display: flex;
		gap: var(--space-2);
		margin-top: var(--space-4);
	}
</style>
