<script lang="ts">
	import BalanceCard from '#lib/components/credits/BalanceCard.svelte';
	import BalanceHistoryTable from '#lib/components/credits/BalanceHistoryTable.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import { getBalance, getBalanceHistory } from '#lib/remote/credits.remote';
</script>

<svelte:head><title>Credits — teggrouter</title></svelte:head>

<h1>Credits</h1>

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
</style>
