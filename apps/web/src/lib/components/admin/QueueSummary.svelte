<script lang="ts">
	import { listAdminTickets } from '#lib/remote/admin-support.remote';

	type Props = { role: 'admin' | 'moderator' };

	let { role }: Props = $props();

	// The defaults of the queue filter: everything still open. Both staff roles may call this,
	// and for a moderator the server already narrows it to their own scope.
	const queue = $derived(
		await listAdminTickets({ status: 'open', assignment: 'everyone', page: 1 })
	);

	const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
</script>

<h2>Support</h2>

{#if queue.counts.matching === 0}
	<p class="line">Nothing is open{role === 'admin' ? '' : ' in your queue'}.</p>
{:else}
	<p class="line">
		<strong>{queue.counts.matching.toLocaleString('en-US')}</strong>
		{plural(queue.counts.matching, 'ticket is', 'tickets are')} open{role === 'admin'
			? ''
			: ' in your queue'}.
		{#if queue.counts.escalated > 0}
			<!--
				Reported tickets are a moderator asking an admin to act, which is the one thing on
				this page that is waiting on a person rather than describing a state.
			-->
			<strong class="flagged">{queue.counts.escalated.toLocaleString('en-US')}</strong>
			{plural(queue.counts.escalated, 'is', 'are')} reported to an admin.
		{/if}
	</p>
{/if}

<p class="more"><a href="/admin/support">Open the support queue</a></p>

<style>
	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-2);
	}

	.line {
		margin-bottom: var(--space-2);
	}

	.flagged {
		color: var(--warning);
	}

	.more {
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
