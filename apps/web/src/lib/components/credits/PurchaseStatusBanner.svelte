<script lang="ts">
	import Badge from '#lib/components/ui/Badge.svelte';
	import {
		getBalance,
		getBalanceHistory,
		getPurchaseStatus,
		type PurchaseStatus
	} from '#lib/remote/credits.remote';

	type Props = { since: number };

	let { since }: Props = $props();

	const POLL_INTERVAL_MS = 2000;
	const POLL_TIMEOUT_MS = 60_000;

	let status = $state<PurchaseStatus | 'timed_out'>('pending');

	/*
	 * The webhook that actually credits the account arrives on DodoPayments' own schedule,
	 * not on the return redirect — this is what makes "purchase confirmed" true on screen
	 * rather than assumed the moment the browser lands back here.
	 */
	$effect(() => {
		let cancelled = false;
		const deadline = Date.now() + POLL_TIMEOUT_MS;

		async function poll() {
			if (cancelled) return;

			const result = await getPurchaseStatus(since);
			if (cancelled) return;

			if (result === 'credited' || result === 'failed') {
				status = result;
				if (result === 'credited') {
					// The balance card and history are already on screen — refresh them in
					// place instead of asking for a reload to see what this banner just said.
					void getBalance().refresh();
					void getBalanceHistory().refresh();
				}
				return;
			}

			if (Date.now() >= deadline) {
				status = 'timed_out';
				return;
			}

			setTimeout(poll, POLL_INTERVAL_MS);
		}

		void poll();

		return () => {
			cancelled = true;
		};
	});
</script>

{#if status === 'pending'}
	<p class="banner pending" role="status">
		<Badge tone="neutral">Confirming</Badge>
		Confirming your purchase — this can take a few seconds.
	</p>
{:else if status === 'credited'}
	<p class="banner credited" role="status">
		<Badge tone="success">Confirmed</Badge>
		Your purchase is confirmed and your balance has been updated.
	</p>
{:else if status === 'failed'}
	<p class="banner failed" role="alert">
		<Badge tone="danger">Not completed</Badge>
		This purchase was not completed, and nothing was charged. Nothing was added to your balance.
	</p>
{:else}
	<p class="banner timed-out" role="status">
		<Badge tone="warning">Still processing</Badge>
		This is taking longer than usual. Your balance will update once it clears — no need to try again.
	</p>
{/if}

<style>
	.banner {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0 0 var(--space-5);
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		font-size: var(--text-sm);
	}

	.credited {
		border-color: color-mix(in oklch, var(--success) 40%, var(--line));
	}

	.failed {
		border-color: color-mix(in oklch, var(--danger) 40%, var(--line));
	}

	.timed-out {
		border-color: color-mix(in oklch, var(--warning) 40%, var(--line));
	}
</style>
