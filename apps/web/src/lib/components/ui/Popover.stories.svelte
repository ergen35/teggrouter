<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import Popover from './Popover.svelte';

	/*
	 * `args` is not decoration here. Naming `component` makes the addon render one instance of
	 * it around the story's own markup, with whatever args the meta carries — so without a
	 * `label` the page contains a trigger button that no screen reader can name, and the a11y
	 * run fails on markup no story wrote.
	 */
	const { Story } = defineMeta({
		title: 'UI/Popover',
		component: Popover,
		args: { label: 'Open menu' },
		tags: ['autodocs']
	});
</script>

{#snippet trigger()}
	<span>eric@example.com</span>
{/snippet}

<Story name="Account menu">
	<div style="display:flex; justify-content:flex-end; padding:2rem">
		<Popover label="Account menu" {trigger}>
			<div style="display:flex; flex-direction:column; font-size:var(--text-sm)">
				<a href="/settings" style="padding:.375rem .5rem">Settings</a>
				<a href="/credits" style="padding:.375rem .5rem">Credits</a>
				<a href="/logout" style="padding:.375rem .5rem">Sign out</a>
			</div>
		</Popover>
	</div>
</Story>
