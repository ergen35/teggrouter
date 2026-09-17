<script lang="ts">
	import ModelDetail from '#lib/components/models/ModelDetail.svelte';

	let { params } = $props();
</script>

<!--
	Deliberately no `<svelte:boundary pending>` here. A boundary with a pending snippet is
	what the server renders, so the page would ship a skeleton to crawlers and resolve only
	in the browser — and a `404` thrown inside the query would be caught by the boundary and
	served as a 200. Awaiting directly costs a slower first byte and gets both right.
-->
<ModelDetail slug={params.slug} />
