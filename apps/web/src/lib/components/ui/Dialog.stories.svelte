<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import Dialog from './Dialog.svelte';

	const { Story } = defineMeta({
		title: 'UI/Dialog',
		component: Dialog,
		tags: ['autodocs']
	});
</script>

<script lang="ts">
	import Button from './Button.svelte';

	let open = $state(false);
</script>

{#snippet footer()}
	<Button variant="ghost" onclick={() => (open = false)}>Keep my account</Button>
	<Button variant="danger">Delete and forfeit 12,480 credits</Button>
{/snippet}

<Story name="Destructive confirmation">
	<Button variant="danger" onclick={() => (open = true)}>Delete account</Button>

	<Dialog bind:open title="Delete your account?" {footer}>
		<p>
			Your API keys stop working immediately and your remaining balance of 12,480 credits is
			forfeited. There are no refunds, so this cannot be reversed or reimbursed.
		</p>
	</Dialog>
</Story>
