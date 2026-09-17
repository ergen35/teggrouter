<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		open?: boolean;
		title: string;
		/** Reserve this for work that genuinely needs protected focus — a destructive
		 *  confirmation, an enrolment flow. Anything else belongs on the page. */
		children: Snippet;
		footer?: Snippet;
	};

	let { open = $bindable(false), title, children, footer }: Props = $props();

	let node: HTMLDialogElement | null = $state(null);

	// `showModal()` is what supplies the focus trap, the inert background and Escape. Toggling
	// the `open` attribute instead gives a dialog that looks right and behaves like a div.
	$effect(() => {
		if (!node) return;
		if (open && !node.open) node.showModal();
		if (!open && node.open) node.close();
	});
</script>

<dialog bind:this={node} onclose={() => (open = false)} aria-labelledby="dialog-title">
	<h2 id="dialog-title">{title}</h2>
	<div class="body">{@render children()}</div>
	{#if footer}
		<div class="footer">{@render footer()}</div>
	{/if}
</dialog>

<style>
	dialog {
		width: min(32rem, calc(100vw - 2rem));
		padding: var(--space-5);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: var(--surface-raised);
		color: var(--text);
		box-shadow: var(--shadow-layer);
	}

	dialog::backdrop {
		/* Tinted from the page's own ink rather than neutral black. */
		background: oklch(0.24 0.015 255 / 0.4);
	}

	h2 {
		font-size: var(--text-lg);
		margin-bottom: var(--space-3);
	}

	.body {
		color: var(--muted);
	}

	.body :global(p:last-child) {
		margin-bottom: 0;
	}

	.footer {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
		margin-top: var(--space-5);
	}
</style>
