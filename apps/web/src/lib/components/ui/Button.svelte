<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';

	type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

	type Props = {
		variant?: Variant;
		size?: 'sm' | 'md';
		/** Renders an anchor instead of a button. */
		href?: string;
		loading?: boolean;
		children: Snippet;
	} & Omit<HTMLButtonAttributes, 'children'> &
		Omit<HTMLAnchorAttributes, 'children' | 'type'>;

	let {
		variant = 'secondary',
		size = 'md',
		href,
		loading = false,
		disabled,
		children,
		...rest
	}: Props = $props();

	// A loading control must stay unclickable; leaving it enabled invites a double submit.
	const inert = $derived(Boolean(disabled) || loading);
</script>

{#if href}
	<a {href} class="btn {variant} {size}" aria-disabled={inert || undefined} {...rest}>
		{@render children()}
	</a>
{:else}
	<button class="btn {variant} {size}" disabled={inert} aria-busy={loading || undefined} {...rest}>
		{@render children()}
	</button>
{/if}

<style>
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
		font-weight: 500;
		text-decoration: none;
		white-space: nowrap;
		cursor: pointer;
		transition:
			background-color var(--duration) var(--ease),
			border-color var(--duration) var(--ease),
			color var(--duration) var(--ease);
	}

	.md {
		height: 2.375rem;
		padding-inline: var(--space-4);
		font-size: var(--text-base);
	}

	.sm {
		height: 1.875rem;
		padding-inline: var(--space-3);
		font-size: var(--text-sm);
	}

	/* A finger is not a cursor: coarse pointers get a target worth aiming at. */
	@media (pointer: coarse) {
		.btn {
			min-height: 2.75rem;
		}
	}

	/* The accent is an event, not decoration — only the primary action spends it. */
	.primary {
		background: var(--accent);
		color: var(--accent-ink);
	}
	.primary:hover:not(:disabled) {
		background: var(--accent-hover);
	}

	.secondary {
		background: var(--surface);
		border-color: var(--line);
		color: var(--text);
	}
	.secondary:hover:not(:disabled) {
		border-color: var(--line-strong);
	}

	.ghost {
		background: transparent;
		color: var(--muted);
	}
	.ghost:hover:not(:disabled) {
		color: var(--text);
		background: var(--surface);
	}

	.danger {
		background: var(--danger);
		color: var(--accent-ink);
	}
	.danger:hover:not(:disabled) {
		filter: brightness(0.92);
	}

	.btn:disabled,
	.btn[aria-disabled='true'] {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.btn[aria-busy='true'] {
		cursor: progress;
	}
</style>
