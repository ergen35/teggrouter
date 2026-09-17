<script lang="ts">
	type Props = {
		width?: string;
		height?: string;
		/** Announced to assistive tech so a loading region is not read as empty. */
		label?: string;
	};

	let { width = '100%', height = '1rem', label = 'Loading' }: Props = $props();
</script>

<span class="skeleton" style:width style:height role="status" aria-live="polite" aria-label={label}
></span>

<style>
	.skeleton {
		display: block;
		border-radius: var(--radius-sm);
		background: var(--surface);
		/*
		 * A single quiet pulse rather than a travelling sheen. The sweeping gradient reads as
		 * decoration and, at list scale, as motion sickness.
		 */
		animation: pulse 1.6s var(--ease) infinite;
	}

	@keyframes pulse {
		0%,
		100% {
			opacity: 1;
		}
		50% {
			opacity: 0.55;
		}
	}
</style>
