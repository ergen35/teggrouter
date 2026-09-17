<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import Button from './Button.svelte';

	const { Story } = defineMeta({
		title: 'UI/Button',
		tags: ['autodocs']
	});
</script>

<Story name="Variants">
	<div style="display:flex; gap:.5rem; flex-wrap:wrap; align-items:center">
		<Button variant="primary">Buy credits</Button>
		<Button variant="secondary">View usage</Button>
		<Button variant="ghost">Cancel</Button>
		<Button variant="danger">Delete account</Button>
	</div>
</Story>

<Story name="Sizes">
	<div style="display:flex; gap:.5rem; align-items:center">
		<Button size="sm">Revoke</Button>
		<Button size="md">Create key</Button>
	</div>
</Story>

<Story name="States">
	<div style="display:flex; gap:.5rem; flex-wrap:wrap; align-items:center">
		<Button variant="primary" disabled>Buy credits</Button>
		<Button variant="primary" loading>Creating key</Button>
		<Button href="/models">Browse models</Button>
	</div>
</Story>
