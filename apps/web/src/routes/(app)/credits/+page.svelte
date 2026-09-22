<script lang="ts">
	import { page } from '$app/state';
	import BalanceCard from '#lib/components/credits/BalanceCard.svelte';
	import BalanceHistoryTable from '#lib/components/credits/BalanceHistoryTable.svelte';
	import PurchaseStatusBanner from '#lib/components/credits/PurchaseStatusBanner.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import { getBalance, getBalanceHistory } from '#lib/remote/credits.remote';

	// `since`: returned from a DodoPayments checkout, polled until the webhook lands (§3.5).
	// `bought`: the local driver's own return, which already credited synchronously.
	const since = $derived.by(() => {
		const raw = page.url.searchParams.get('since');
		const parsed = raw ? Number(raw) : NaN;
		return Number.isFinite(parsed) ? parsed : null;
	});
	const justBought = $derived(page.url.searchParams.has('bought'));
</script>

<svelte:head><title>Credits — teggrouter</title></svelte:head>

<h1>Credits</h1>

{#if since !== null}
	<PurchaseStatusBanner {since} />
{:else if justBought}
	<p class="banner credited" role="status">Credits added to your balance.</p>
{/if}

<!--
	A pending boundary is fine here: the page is behind authentication, so nothing indexes it
	and perceived speed is worth more than a slower first byte.
-->
<svelte:boundary>
	{#snippet pending()}
		<div class="loading">
			<Skeleton height="3rem" width="14rem" label="Loading balance" />
			<Skeleton height="10rem" />
		</div>
	{/snippet}

	{#await Promise.all([getBalance(), getBalanceHistory()]) then [balance, movements]}
		<BalanceCard balance={balance.balance} lastPurchaseCredits={balance.lastPurchaseCredits} />
		<h2>History</h2>
		<BalanceHistoryTable {movements} />
	{/await}
</svelte:boundary>

<style>
	h1 {
		margin-bottom: var(--space-6);
	}

	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-3);
	}

	.loading {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
	}

	.banner {
		margin: 0 0 var(--space-5);
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in oklch, var(--success) 40%, var(--line));
		border-radius: var(--radius-md);
		font-size: var(--text-sm);
	}
</style>
