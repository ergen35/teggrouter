<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import Badge from './Badge.svelte';

	const { Story } = defineMeta({
		title: 'UI/Badge',
		component: Badge,
		tags: ['autodocs']
	});
</script>

<Story name="Tones">
	<div style="display:flex; gap:.5rem; flex-wrap:wrap">
		<Badge>Open</Badge>
		<Badge tone="success">Available</Badge>
		<Badge tone="warning">Degraded</Badge>
		<Badge tone="danger">Revoked</Badge>
	</div>
</Story>
