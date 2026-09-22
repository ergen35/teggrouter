<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { packs, formatUsd } from '@teggrouter/shared';
</script>

<svelte:head>
	<title>teggrouter — affordable access to Claude, GPT and more</title>
	<meta
		name="description"
		content="One OpenAI-compatible API for Claude, GPT and other models, billed in prepaid credits. No subscription."
	/>
</svelte:head>

<div class="page">
	<section class="statement">
		<h1>Affordable access to the models you already use</h1>
		<p>Claude, GPT and others, through one OpenAI-compatible API.</p>
	</section>

	<hr />

	<section class="credits">
		<h2>You pay in credits</h2>
		<p>
			Buy credits once and each request spends some of them. There is no subscription and no monthly
			commitment, so a quiet month costs nothing.
		</p>
		<p>Credits do not expire.</p>
	</section>

	<hr />

	<section class="packs" aria-labelledby="packs-heading">
		<h2 id="packs-heading">Credit packs</h2>

		<ul>
			{#each packs as pack (pack.id)}
				<li>
					<p class="price">{formatUsd(pack.amountCents)}</p>
					<p class="credits-count">{pack.credits.toLocaleString('en-US')} credits</p>
					<Button variant="primary" href="/credits/buy">Buy credits</Button>
				</li>
			{/each}
		</ul>

		<!--
			The refund position belongs where the decision is made, not only in the footer: this
			is the last thing read before the button.
		-->
		<p class="refund">
			Credits are non-refundable, whatever the reason.
			<a href="/refund-policy">Read the refund policy</a>
		</p>
	</section>
</div>

<style>
	.page {
		max-width: var(--page-max);
		margin: 0 auto;
		padding: var(--space-8) var(--space-4) 0;
	}

	.statement h1 {
		max-width: 18ch;
	}

	.statement p {
		margin-top: var(--space-4);
		font-size: var(--text-md);
		color: var(--muted);
	}

	.credits h2,
	.packs h2 {
		font-size: var(--text-lg);
		margin-bottom: var(--space-3);
	}

	.credits p {
		color: var(--muted);
	}

	ul {
		list-style: none;
		margin: 0 0 var(--space-5);
		padding: 0;
		display: grid;
		gap: var(--space-5);
		grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
		max-width: 44rem;
	}

	li {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
		/* A hairline column, not a card: the packs differ by figure, not by container. */
		border-top: 1px solid var(--line);
		padding-top: var(--space-4);
	}

	.price {
		margin: 0;
		font-size: var(--text-xl);
		font-weight: 600;
		letter-spacing: -0.02em;
	}

	.credits-count {
		margin: 0 0 var(--space-2);
		font-family: var(--font-mono);
		font-size: var(--text-sm);
		color: var(--muted);
	}

	.refund {
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
