<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import Skeleton from './Skeleton.svelte';

	const { Story } = defineMeta({
		title: 'UI/Skeleton',
		component: Skeleton,
		tags: ['autodocs']
	});
</script>

<Story name="Loading a balance">
	<div style="display:flex; flex-direction:column; gap:.5rem; max-width:20rem">
		<Skeleton height="2rem" width="8rem" label="Loading balance" />
		<Skeleton height="1rem" />
		<Skeleton height="1rem" width="70%" />
	</div>
</Story>
