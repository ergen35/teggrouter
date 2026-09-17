<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		open?: boolean;
		/** Which edge the panel aligns to. */
		align?: 'start' | 'end';
		label: string;
		/** Called whenever the panel opens or closes, however it happened. */
		onOpenChange?: (open: boolean) => void;
		trigger: Snippet;
		children: Snippet;
	};

	let {
		open = $bindable(false),
		align = 'end',
		label,
		onOpenChange,
		trigger,
		children
	}: Props = $props();

	let root: HTMLDivElement | null = $state(null);

	/*
	 * Every path that opens or closes the panel goes through here — the trigger, Escape, and a
	 * pointer outside. A consumer that acts on opening (marking notifications read, say) would
	 * otherwise have to guess which of the three fired, or watch `open` from an effect.
	 */
	function setOpen(next: boolean) {
		if (next === open) return;
		open = next;
		onOpenChange?.(next);
	}

	/**
	 * Deliberately not the native popover attribute: it puts the panel in the top layer, where
	 * positioning depends on CSS anchor positioning that Firefox and Safari do not ship yet.
	 * A positioned panel with explicit dismissal behaves the same in every browser.
	 */
	$effect(() => {
		if (!open) return;

		const onpointerdown = (event: PointerEvent) => {
			if (root && !root.contains(event.target as Node)) setOpen(false);
		};
		const onkeydown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') setOpen(false);
		};

		document.addEventListener('pointerdown', onpointerdown);
		document.addEventListener('keydown', onkeydown);
		return () => {
			document.removeEventListener('pointerdown', onpointerdown);
			document.removeEventListener('keydown', onkeydown);
		};
	});
</script>

<div class="root" bind:this={root}>
	<button
		type="button"
		class="trigger"
		aria-expanded={open}
		aria-haspopup="true"
		aria-label={label}
		onclick={() => setOpen(!open)}
	>
		{@render trigger?.()}
	</button>

	{#if open}
		<div class="panel {align}">{@render children?.()}</div>
	{/if}
</div>

<style>
	.root {
		position: relative;
		display: inline-flex;
	}

	.trigger {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		background: none;
		border: 0;
		padding: var(--space-1);
		border-radius: var(--radius-sm);
		color: inherit;
		cursor: pointer;
	}

	.panel {
		position: absolute;
		top: calc(100% + var(--space-2));
		z-index: 40;
		min-width: 12rem;
		padding: var(--space-2);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: var(--surface-raised);
		box-shadow: var(--shadow-layer);
	}

	.start {
		left: 0;
	}
	.end {
		right: 0;
	}
</style>
