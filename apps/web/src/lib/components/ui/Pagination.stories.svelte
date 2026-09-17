<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import Pagination from './Pagination.svelte';

	const { Story } = defineMeta({
		title: 'UI/Pagination',
		component: Pagination,
		tags: ['autodocs']
	});
</script>

<script lang="ts">
	let short = $state(2);
	let long = $state(9);
</script>

<Story name="Few pages">
	<Pagination page={short} pageCount={5} onchange={(p) => (short = p)} />
</Story>

<Story name="Many pages">
	<Pagination page={long} pageCount={42} onchange={(p) => (long = p)} />
</Story>
