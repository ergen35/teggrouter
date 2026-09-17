<script lang="ts">
	import Navbar from '#lib/components/layout/Navbar.svelte';
	import Footer from '#lib/components/layout/Footer.svelte';

	let { data, children } = $props();
</script>

<Navbar signedIn={data.signedIn} />
<main>{@render children()}</main>
<Footer />

<style>
	main {
		min-height: 60vh;
	}
</style>
