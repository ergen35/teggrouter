<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Table from '#lib/components/ui/Table.svelte';
	import { packs, formatUsd } from '@teggrouter/shared';

	const perDollar = (credits: number, cents: number) => Math.round(credits / (cents / 100));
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
		<h2>What a credit buys</h2>
		<p>
			A credit is the unit the upstream provider reports, passed through unchanged. We do not
			compute a cost of our own, so there is no per-token formula on our side that could disagree
			with theirs.
		</p>
		<p>Rates differ by model and are listed on each model page. As a rough anchor:</p>

		<Table caption="Indicative cost per million tokens, by model" hideCaption>
			<thead>
				<tr>
					<th>Model</th>
					<th data-numeric>Input</th>
					<th data-numeric>Output</th>
				</tr>
			</thead>
			<tbody>
				<tr><td>Claude Opus 5</td><td data-numeric>12</td><td data-numeric>60</td></tr>
				<tr><td>GPT-5.6 Terra</td><td data-numeric>8</td><td data-numeric>32</td></tr>
				<tr><td>Gemini 3.5 Pro</td><td data-numeric>5</td><td data-numeric>20</td></tr>
				<tr><td>DeepSeek V4</td><td data-numeric>0.6</td><td data-numeric>1.8</td></tr>
			</tbody>
		</Table>

		<p class="footnote">
			<a href="/models">The full catalogue</a> has every model with its current rate and measured availability.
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
