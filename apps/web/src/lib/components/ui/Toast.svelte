<script lang="ts">
	import { X } from 'lucide-svelte';
	import { toasts } from './toasts.svelte';
</script>

<!--
	One region, mounted once in the root layout. `polite` for the region as a whole; a failure
	escalates to `alert` on its own node so it interrupts rather than queueing behind a
	success message the user no longer needs.
-->
<div class="region" role="region" aria-live="polite" aria-label="Notifications">
	{#each toasts.items as toast (toast.id)}
		<div class="toast {toast.tone}" role={toast.tone === 'danger' ? 'alert' : 'status'}>
			<span>{toast.message}</span>
			<button type="button" aria-label="Dismiss" onclick={() => toasts.dismiss(toast.id)}>
				<X size={14} aria-hidden="true" />
			</button>
		</div>
	{/each}
</div>

<style>
	.region {
		position: fixed;
		bottom: var(--space-4);
		right: var(--space-4);
		z-index: 60;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		max-width: min(24rem, calc(100vw - 2rem));
	}

	.toast {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-3) var(--space-3) var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: var(--surface-raised);
		box-shadow: var(--shadow-layer);
		font-size: var(--text-sm);
		animation: enter 180ms var(--ease);
	}

	.success {
		border-color: color-mix(in oklch, var(--success) 40%, var(--line));
	}
	.danger {
		border-color: color-mix(in oklch, var(--danger) 40%, var(--line));
	}

	button {
		flex-shrink: 0;
		display: inline-flex;
		background: none;
		border: 0;
		padding: 2px;
		border-radius: var(--radius-sm);
		color: var(--muted);
		cursor: pointer;
	}

	button:hover {
		color: var(--text);
	}

	/* From an already-visible default, so a dropped animation leaves the toast readable. */
	@keyframes enter {
		from {
			transform: translateY(4px);
			opacity: 0.4;
		}
	}
</style>
