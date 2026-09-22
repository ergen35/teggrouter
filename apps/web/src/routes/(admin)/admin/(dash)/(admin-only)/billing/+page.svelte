<script lang="ts">
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import BillingEvaluator from '#lib/components/admin/BillingEvaluator.svelte';
	import { getBillingPolicy } from '#lib/remote/admin-billing.remote';

	// `$derived`, not `{#await}`: `applyBillingPolicy` refreshes this query from the server on a
	// successful apply, and an `{#await}` block resolves once and never sees the refresh.
	const state = $derived(await getBillingPolicy());
</script>

<svelte:head><title>Billing — teggrouter admin</title></svelte:head>

<h1>Billing</h1>

<p class="lede">
	What a request costs the platform, and what it sells for. The purchase rate and provider cost grid
	are the most confidential numbers here — this screen is the only place either one is ever read,
	and a moderator never reaches it.
</p>

<svelte:boundary>
	{#snippet pending()}
		<Skeleton height="24rem" label="Loading the pricing grid" />
	{/snippet}

	<BillingEvaluator
		current={state.current}
		history={state.history}
		packs={state.packs}
		creditsInCirculation={state.creditsInCirculation}
		evaluation={state.evaluation}
	/>
</svelte:boundary>

<style>
	h1 {
		margin-bottom: var(--space-3);
	}

	.lede {
		max-width: var(--measure);
		color: var(--muted);
		margin-bottom: var(--space-6);
	}
</style>
