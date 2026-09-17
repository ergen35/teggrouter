<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import Toast from './Toast.svelte';

	const { Story } = defineMeta({
		title: 'UI/Toast',
		component: Toast,
		tags: ['autodocs']
	});
</script>

<script lang="ts">
	import Button from './Button.svelte';
	import { toasts } from './toasts.svelte';
</script>

<Story name="Confirmations">
	<div style="display:flex; gap:.5rem; flex-wrap:wrap">
		<Button onclick={() => toasts.show('API key copied to clipboard')}>Neutral</Button>
		<Button onclick={() => toasts.show('Key revoked', 'success')}>Success</Button>
		<Button
			onclick={() => toasts.show('Could not reach the provider. Nothing was charged.', 'danger')}
		>
			Failure
		</Button>
	</div>
	<Toast />
</Story>
