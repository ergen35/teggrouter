<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Table from '#lib/components/ui/Table.svelte';
	import { dec, packs, formatUsd, type SaleTier } from '@teggrouter/shared';
	import { getSaleGrid } from '#lib/remote/pricing.remote';

	const perDollar = (credits: number, cents: number) => Math.round(credits / (cents / 100));
	const number = (n: number) => n.toLocaleString('en-US');

	/** "Up to 10,000", "10,001 – 100,000", "Over 100,000" — the label a tier row is read by. */
	function range(tier: SaleTier, previousUpTo: number | null): string {
		if (tier.upTo === null) return `Over ${number(previousUpTo ?? 0)} tokens`;
		if (previousUpTo === null) return `Up to ${number(tier.upTo)} tokens`;
		return `${number(previousUpTo + 1)} – ${number(tier.upTo)} tokens`;
	}

	// This page is public and indexable, so the grid is awaited directly — no `pending`
	// boundary, which would render a skeleton to search engines and to a scraper both (§9).
	const grid = $derived(await getSaleGrid());
</script>

<svelte:head>
	<title>Pricing — teggrouter</title>
	<meta
		name="description"
		content="Three credit packs, no subscription, no free tier. Credits do not expire."
	/>
</svelte:head>

<div class="page">
	<h1>Pricing</h1>
	<p class="lead">
		Three packs. No subscription, no monthly minimum, no free tier. Bigger packs carry more credits
		per dollar; that is the only discount there is.
	</p>

	<ul class="packs">
		{#each packs as pack (pack.id)}
			<li>
				<p class="price">{formatUsd(pack.amountCents)}</p>
				<p class="credits">{pack.credits.toLocaleString('en-US')} credits</p>
				<p class="rate">{perDollar(pack.credits, pack.amountCents)} credits per dollar</p>
				<Button variant="primary" href="/credits/buy">Buy credits</Button>
			</li>
		{/each}
	</ul>

	<p class="refund">
		Credits are non-refundable, whatever the reason, and are forfeited if you close your account.
		<a href="/refund-policy">Read the refund policy</a> before you buy.
	</p>

	<section>
		<h2>What a request costs</h2>
		<p>
			Every request bills on its total tokens — input plus output — against a fixed grid of tiers,
			the same grid for every model. There is no per-token rate: a 90,000-token request costs
			exactly what a 15,000-token one costs, because both land in the same tier.
		</p>

		<Table caption="Credit price by tier" hideCaption>
			<thead>
				<tr>
					<th>Total tokens</th>
					<th data-numeric>Price</th>
				</tr>
			</thead>
			<tbody>
				{#each grid.saleTiers as tier, i (tier.upTo ?? 'open')}
					<tr>
						<td>{range(tier, grid.saleTiers[i - 1]?.upTo ?? null)}</td>
						<td data-numeric>{dec(tier.credits)} credit{dec(tier.credits) === '1' ? '' : 's'}</td>
					</tr>
				{/each}
			</tbody>
		</Table>

		<p class="footnote">
			A large context is an advantage here, not a penalty — the trade is that the floor price of any
			request makes teggrouter a poor fit for small, per-keystroke completions.
			<a href="/models">The full catalogue</a> has every model with its measured uptime.
		</p>
	</section>

	<section>
		<h2>Questions people ask before buying</h2>
		<dl>
			<div>
				<dt>Do credits expire?</dt>
				<dd>No, not while your account is open.</dd>
			</div>
			<div>
				<dt>Is there a free trial?</dt>
				<dd>No. The smallest pack is the smallest commitment.</dd>
			</div>
			<div>
				<dt>What if a request fails?</dt>
				<dd>You are not charged for it.</dd>
			</div>
			<div>
				<dt>Can prices change?</dt>
				<dd>
					Yes — an admin can retune the grid above. When a tier's price actually changes, it applies
					to credits you already hold too, not only to the next pack you buy, and every affected
					account is notified.
				</dd>
			</div>
			<div>
				<dt>Can I be billed monthly instead?</dt>
				<dd>No. Everything here is prepaid, which is also why there is nothing to cancel.</dd>
			</div>
		</dl>
	</section>
</div>

<style>
	.page {
		max-width: var(--page-max);
		margin: 0 auto;
		padding: var(--space-7) var(--space-4) var(--space-8);
	}

	.lead {
		margin-top: var(--space-4);
		color: var(--muted);
		font-size: var(--text-md);
	}

	.packs {
		list-style: none;
		margin: var(--space-6) 0 var(--space-4);
		padding: 0;
		display: grid;
		gap: var(--space-5);
		grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
		max-width: 44rem;
	}

	.packs li {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-1);
		border-top: 1px solid var(--line);
		padding-top: var(--space-4);
	}

	.price {
		margin: 0;
		font-size: var(--text-xl);
		font-weight: 600;
		letter-spacing: -0.02em;
	}

	.credits {
		margin: 0;
		font-family: var(--font-mono);
		font-size: var(--text-sm);
	}

	.rate {
		margin: 0 0 var(--space-3);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.refund {
		color: var(--muted);
		font-size: var(--text-sm);
	}

	section {
		margin-top: var(--space-8);
		max-width: var(--measure);
	}

	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-3);
	}

	section p {
		color: var(--muted);
	}

	.footnote {
		font-size: var(--text-sm);
		margin-top: var(--space-4);
	}

	dl {
		margin: 0;
	}

	dl div {
		border-top: 1px solid var(--line);
		padding: var(--space-4) 0;
	}

	dt {
		font-weight: 500;
		margin-bottom: var(--space-1);
	}

	dd {
		margin: 0;
		color: var(--muted);
	}
</style>
