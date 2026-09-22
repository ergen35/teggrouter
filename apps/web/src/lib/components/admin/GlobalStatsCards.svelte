<script lang="ts">
	import { formatUsd } from '@teggrouter/shared';
	import { formatCredits } from '#lib/utils/credits';
	import type { PlatformTotals } from '#lib/remote/admin-metrics.remote';

	type Props = { totals: PlatformTotals };

	let { totals }: Props = $props();

	const number = (n: number) => n.toLocaleString('en-US');

	/* A ratio of two counts, not of two credit amounts — this one is safe as a JS number. */
	const PERCENT = new Intl.NumberFormat('en-US', {
		style: 'percent',
		maximumFractionDigits: 1
	});

	/*
	 * A card either carries a figure or says why it has none. Printing `0` for a range nobody
	 * used reads as a measurement of zero, which is a different claim from "there was nothing
	 * here to measure" — and the second one is the true one.
	 */
	type Card = { label: string; value: string | null; none?: string; note?: string };

	/** No row in the range carried a cost, so the spend is nothing rather than a measured zero. */
	const nothingCharged = $derived(totals.requests > 0 && totals.unbilled === totals.requests);

	/*
	 * Whether the platform is metered is a claim about successful requests only (§8.1bis,
	 * PRODUCT.md). A failed or timed-out request has no cost because it produced nothing, so a
	 * range holding none but those says nothing about what the provider reports for one that
	 * works — and must not be allowed to say it anyway.
	 */
	const nothingMetered = $derived(
		totals.successes > 0 && totals.unbilledSuccesses === totals.successes
	);

	/* Plural agreement settled once, so the sentence below reads at one row and at a thousand. */
	const unbilledNoun = $derived(totals.unbilledSuccesses === 1 ? 'request' : 'requests');
	const unbilledVerb = $derived(totals.unbilledSuccesses === 1 ? 'was' : 'were');

	const cards = $derived<Card[]>([
		{
			label: 'Accounts',
			value: totals.accounts === 0 ? null : number(totals.accounts),
			none: 'No accounts yet.',
			note: 'All time, staff included.'
		},
		{
			label: 'Active in range',
			// Guarded on its own figure rather than on the request count: `count(distinct user_id)`
			// skips requests whose account has been deleted, so the two disagree for a range whose
			// callers are all gone — and a printed `0` would then claim nobody was active.
			value: totals.activeAccounts === 0 ? null : number(totals.activeAccounts),
			none:
				totals.requests === 0
					? 'No requests in this range.'
					: 'Every request in this range came from an account that has since been deleted.',
			note: 'Accounts that made at least one request.'
		},
		{
			// Money, from `amount_cents` integers. `creditsSold` sits in the same aggregate and
			// would print '18,000' where '$60' belongs without a single type objecting.
			label: 'Revenue',
			value: totals.purchases === 0 ? null : formatUsd(totals.revenueCents),
			none: 'No payment completed in this range.',
			note: `${number(totals.purchases)} payment${totals.purchases === 1 ? '' : 's'} completed.`
		},
		{
			label: 'Credits sold',
			value: totals.purchases === 0 ? null : formatCredits(totals.creditsSold),
			none: 'No payment completed in this range.'
		},
		{
			label: 'Credits spent',
			value: totals.requests === 0 || nothingCharged ? null : formatCredits(totals.creditsSpent),
			none:
				totals.requests === 0
					? 'No requests in this range.'
					: 'Nothing in this range carried a cost, so no credits were spent.'
		},
		{
			label: 'Requests',
			value: totals.requests === 0 ? null : number(totals.requests),
			none: 'No requests in this range.'
		},
		{
			label: 'Error rate',
			value: totals.requests === 0 ? null : PERCENT.format(totals.errors / totals.requests),
			none: 'No requests to rate.',
			note: `${number(totals.errors)} of ${number(totals.requests)} failed or timed out.`
		}
	]);
</script>

<dl>
	{#each cards as card (card.label)}
		<div>
			<dt>{card.label}</dt>
			{#if card.value === null}
				<dd class="none">{card.none}</dd>
			{:else}
				<!--
					The note lives inside the `dd`: a `div` wrapping a definition may hold nothing but
					`dt` and `dd`, and these notes carry the qualifier that makes the figure readable
					("All time, staff included."), which is the worst thing to drop.
				-->
				<dd>
					{card.value}
					{#if card.note}<span class="note">{card.note}</span>{/if}
				</dd>
			{/if}
		</div>
	{/each}
</dl>

{#if nothingMetered}
	<p class="standing">
		Usage is recorded but not yet metered: the provider does not report a cost per request, so every
		successful request in this range was logged and none was charged. Credits spent stays at zero
		until that changes.
	</p>
{:else if totals.requests > 0 && totals.successes === 0}
	<p class="standing">
		Every request in this range failed or timed out. A request that fails carries no cost either
		way, so this range says nothing about whether usage is being metered.
	</p>
{:else if totals.unbilledSuccesses > 0}
	<p class="standing">
		{number(totals.unbilledSuccesses)} successful {unbilledNoun} arrived without a cost from the provider
		and {unbilledVerb} not charged.
	</p>
{/if}

<style>
	dl {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
		gap: var(--space-5);
		margin: 0 0 var(--space-5);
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
		font-size: var(--text-xl);
		font-variant-numeric: tabular-nums;
		line-height: 1.1;
	}

	/* A sentence must not be set in numeral type, or it reads as a value. */
	dd.none {
		font-size: var(--text-sm);
		color: var(--muted);
		line-height: 1.4;
	}

	.note {
		display: block;
		margin-top: var(--space-1);
		font-size: var(--text-xs);
		font-variant-numeric: normal;
		line-height: 1.4;
		color: var(--muted);
	}

	.standing {
		max-width: var(--measure);
		color: var(--muted);
		font-size: var(--text-sm);
		margin: 0 0 var(--space-6);
	}
</style>
