<script lang="ts">
	import AppNav from '#lib/components/layout/AppNav.svelte';

	let { data, children } = $props();
</script>

<AppNav email={data.email} staff={data.staff} />
<main>{@render children()}</main>

<style>
	main {
		max-width: var(--page-max);
		margin: 0 auto;
		padding: var(--space-6) var(--space-4) var(--space-9);
	}
</style>
