<script lang="ts">
	import type { Snippet } from 'svelte';

	export type TabItem = { id: string; label: string; content: Snippet };

	type Props = {
		/** Prefixes the generated element ids, so several tab sets can share a page. */
		name: string;
		items: TabItem[];
		active?: string;
	};

	/*
	 * `items` defaults to an empty list rather than relying on the caller: the fallback for
	 * `active` reads `items[0]`, and a component whose default value throws is a component
	 * that cannot be rendered before its data arrives.
	 */
	let { name, items = [], active = $bindable(items[0]?.id) }: Props = $props();

	let buttons: HTMLButtonElement[] = $state([]);

	/**
	 * Arrow keys move between tabs and focus follows selection, which is the expected pattern
	 * for tabs whose panels are cheap to render. Home and End jump to the ends.
	 */
	function onkeydown(event: KeyboardEvent) {
		const current = items.findIndex((item) => item.id === active);
		if (current === -1) return;

		const next = {
			ArrowRight: (current + 1) % items.length,
			ArrowLeft: (current - 1 + items.length) % items.length,
			Home: 0,
			End: items.length - 1
		}[event.key];

		if (next === undefined) return;
		event.preventDefault();
		active = items[next].id;
		buttons[next]?.focus();
	}
</script>

<div class="tabs" role="tablist">
	{#each items as item, i (item.id)}
		<button
			bind:this={buttons[i]}
			type="button"
			role="tab"
			id="{name}-tab-{item.id}"
			aria-controls="{name}-panel-{item.id}"
			aria-selected={active === item.id}
			tabindex={active === item.id ? 0 : -1}
			class:selected={active === item.id}
			onclick={() => (active = item.id)}
			{onkeydown}
		>
			{item.label}
		</button>
	{/each}
</div>

{#each items as item (item.id)}
	{#if active === item.id}
		<div
			role="tabpanel"
			id="{name}-panel-{item.id}"
			aria-labelledby="{name}-tab-{item.id}"
			tabindex="0"
		>
			{@render item.content()}
		</div>
	{/if}
{/each}

<style>
	.tabs {
		display: flex;
		gap: var(--space-1);
		border-bottom: 1px solid var(--line);
		margin-bottom: var(--space-5);
		overflow-x: auto;
	}

	button {
		appearance: none;
		background: none;
		border: 0;
		/*
		 * The selected marker is a 2px rule on the shared baseline, not a filled pill: it sits
		 * on the same line the tablist already draws, so nothing moves when selection changes.
		 */
		border-bottom: 2px solid transparent;
		margin-bottom: -1px;
		padding: var(--space-2) var(--space-3);
		color: var(--muted);
		font-size: var(--text-base);
		font-weight: 500;
		white-space: nowrap;
		cursor: pointer;
		transition:
			color var(--duration) var(--ease),
			border-color var(--duration) var(--ease);
	}

	button:hover {
		color: var(--text);
	}

	.selected {
		color: var(--text);
		border-bottom-color: var(--text);
	}

	[role='tabpanel']:focus-visible {
		outline-offset: 4px;
	}
</style>
