<script lang="ts">
	import Badge from '#lib/components/ui/Badge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { formatCredits, isLowBalance, lowBalanceThreshold } from '#lib/utils/credits';

	type Props = { balance: string; lastPurchaseCredits: string | null };

	let { balance, lastPurchaseCredits }: Props = $props();

	const low = $derived(isLowBalance(balance, lastPurchaseCredits));
	const threshold = $derived(lowBalanceThreshold(lastPurchaseCredits));
</script>

<section>
	<p class="label">Balance</p>
	<p class="amount">
		<!-- The accent is spent here, on live data, and on the primary action. Nowhere else. -->
		<span class="figure">{formatCredits(balance)}</span>
		<span class="unit">credits</span>
		{#if low}<Badge tone="warning">Running low</Badge>{/if}
	</p>

	{#if low && threshold}
		<p class="note">
			Below {formatCredits(threshold)} credits, which is 10% of your last top-up. We email you once when
			that happens.
		</p>
	{:else if lastPurchaseCredits === null}
		<p class="note">
			No top-up yet, so there is no low-balance alert to send. It starts after your first purchase.
		</p>
	{/if}

	<Button variant="primary" href="/credits/buy">Buy credits</Button>
</section>

<style>
	section {
		border-top: 1px solid var(--line);
		padding-top: var(--space-4);
		margin-bottom: var(--space-7);
	}

	.label {
		margin: 0 0 var(--space-2);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	.amount {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		margin: 0 0 var(--space-3);
	}

	.figure {
		font-size: var(--text-2xl);
		font-weight: 600;
		letter-spacing: -0.03em;
		font-variant-numeric: tabular-nums;
		color: var(--accent);
	}

	.unit {
		color: var(--muted);
	}

	.note {
		max-width: var(--measure);
		margin-bottom: var(--space-4);
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
