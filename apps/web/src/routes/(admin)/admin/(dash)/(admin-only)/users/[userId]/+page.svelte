<script lang="ts">
	import { page } from '$app/state';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import UserDetailPanel from '#lib/components/admin/UserDetailPanel.svelte';
	import { getUserDetail } from '#lib/remote/admin-users.remote';

	const userId = $derived(page.params.userId!);

	/*
	 * `$derived(await …)`, never `{#await}`: the ban, unban and adjustment forms all call
	 * `getUserDetail(userId).refresh()` on the server, and an `{#await}` block resolves once
	 * and then keeps showing a balance, a ban state and a key count that are quietly wrong.
	 */
	const detail = $derived(await getUserDetail(userId));
</script>

<!--
	Fixed, and deliberately not the account's name: `<svelte:head>` sits outside every boundary,
	so reading the suspended value here would suspend the whole component instead of just the
	panel — and `<svelte:head>` cannot be moved inside a block to avoid that. The name is the
	`<h1>`, which is where it is read anyway.
-->
<svelte:head><title>Account — teggrouter admin</title></svelte:head>

<p class="back"><a href="/admin/users">← All users</a></p>

<svelte:boundary>
	{#snippet pending()}
		<Skeleton height="4rem" width="18rem" label="Loading account" />
		<div class="gap"></div>
		<Skeleton height="20rem" />
	{/snippet}

	<UserDetailPanel {detail} />
</svelte:boundary>

<style>
	.back {
		font-size: var(--text-sm);
		margin-bottom: var(--space-4);
	}

	.gap {
		height: var(--space-5);
	}
</style>
