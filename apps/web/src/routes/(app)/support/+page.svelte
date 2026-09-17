<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import TicketList from '#lib/components/support/TicketList.svelte';
	import { listTickets, openTicket } from '#lib/remote/support.remote';

	const subject = $derived(openTicket.fields.subject);
	const body = $derived(openTicket.fields.body);

	// Reactive form, because `replyToTicket` refreshes this list from the server. See
	// `support/[ticketId]/+page.svelte` for why an `{#await}` block would go stale.
	const tickets = $derived(await listTickets());
</script>

<svelte:head><title>Support — teggrouter</title></svelte:head>

<h1>Support</h1>

<p class="lede">
	Write here and a person answers. Include your request id from the usage page if the question is
	about a specific request — it is the fastest way to the answer.
</p>

<section>
	<h2>Open a ticket</h2>

	<form {...openTicket}>
		<label for="ticket-subject">Subject</label>
		<input {...subject.as('text')} id="ticket-subject" maxlength="120" autocomplete="off" />

		<label for="ticket-body">What is happening?</label>
		<textarea {...body.as('text')} id="ticket-body" rows="6" maxlength="5000"></textarea>

		{#each openTicket.fields.allIssues() ?? [] as issue (issue.message)}
			<p class="issue" role="alert">{issue.message}</p>
		{/each}

		<Button variant="primary" type="submit" loading={Boolean(openTicket.pending)}>
			Send to support
		</Button>
	</form>
</section>

<section>
	<h2>Your tickets</h2>

	<svelte:boundary>
		{#snippet pending()}
			<Skeleton height="8rem" label="Loading your tickets" />
		{/snippet}

		{#if tickets.length === 0}
			<p class="empty">No tickets yet.</p>
		{:else}
			<TicketList {tickets} />
		{/if}
	</svelte:boundary>
</section>

<style>
	h1 {
		margin-bottom: var(--space-3);
	}

	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-4);
	}

	.lede {
		max-width: var(--measure);
		color: var(--muted);
		margin-bottom: var(--space-6);
	}

	section {
		padding-bottom: var(--space-6);
		margin-bottom: var(--space-6);
		border-bottom: 1px solid var(--line);
	}

	section:last-child {
		border-bottom: 0;
	}

	form {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		max-width: var(--measure);
	}

	label {
		margin-bottom: var(--space-2);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	input,
	textarea {
		width: 100%;
		padding: var(--space-2) var(--space-3);
		margin-bottom: var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: var(--text-base);
	}

	input {
		height: 2.375rem;
		padding-block: 0;
	}

	textarea {
		resize: vertical;
		line-height: 1.6;
	}

	.issue {
		margin-bottom: var(--space-3);
		color: var(--danger);
		font-size: var(--text-sm);
	}

	.empty {
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
