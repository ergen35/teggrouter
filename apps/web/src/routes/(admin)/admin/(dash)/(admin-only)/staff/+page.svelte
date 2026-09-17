<script lang="ts">
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import StaffTable from '#lib/components/admin/StaffTable.svelte';
	import { listStaff } from '#lib/remote/admin-staff.remote';

	/*
	 * Awaited in a `$derived`, not in an `{#await}` block. `setStaffPassword` refreshes this
	 * query and only the reactive form reads that update; `{#await listStaff()}` resolves once
	 * and then shows a list that is quietly out of date.
	 */
	const staff = $derived(await listStaff());

	const admins = $derived(staff.members.filter((m) => m.role === 'admin').length);
	const moderators = $derived(staff.members.length - admins);
</script>

<svelte:head><title>Staff — teggrouter admin</title></svelte:head>

<h1>Staff</h1>

<p class="lede">
	Every account that can reach this area. A password set here takes effect immediately and is not
	emailed to anyone, so you hand it over yourself.
</p>

<!--
	Behind the staff guard and never indexed, so a pending snippet costs nothing here. Everything
	that reads the query sits inside it, the count included: a read outside suspends the whole page
	instead, and the skeleton below would never be what anyone sees.
-->
<svelte:boundary>
	{#snippet pending()}
		<Skeleton height="12rem" label="Loading staff accounts" />
	{/snippet}

	<p class="count">
		{staff.members.length} staff account{staff.members.length === 1 ? '' : 's'}: {admins}
		admin{admins === 1 ? '' : 's'}, {moderators} moderator{moderators === 1 ? '' : 's'}.
	</p>

	<StaffTable members={staff.members} policy={staff.policy} />
</svelte:boundary>

<p class="note">
	An account marked “Not enrolled” has not finished signing in yet: the admin layout sends it to
	two-factor enrolment before any other page opens.
</p>

<style>
	h1 {
		margin-bottom: var(--space-3);
	}

	.lede {
		max-width: var(--measure);
		color: var(--muted);
		margin-bottom: var(--space-5);
	}

	.count,
	.note {
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.count {
		margin-bottom: var(--space-3);
	}

	.note {
		margin-top: var(--space-4);
		max-width: var(--measure);
	}
</style>
