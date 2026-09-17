<!--
	Not `support/TicketThread.svelte`. That component collapses every staff member into
	"teggrouter support" and the customer into "The customer" — correct for the customer's own
	page, useless in a queue where the next question is which colleague answered and who the
	person writing is. `viewerIs` cannot express "mine versus another staff member's" either.
	The shared component is left exactly as it is, because `(app)` depends on its wording.
-->
<script lang="ts">
	import { formatDateTime } from '#lib/utils/dates';
	import type { AdminTicketMessage } from '#lib/remote/admin-support.remote';

	type Props = {
		messages: AdminTicketMessage[];
		/** The requester, named: "The customer" is the one thing staff already know. */
		requesterName: string;
	};

	let { messages, requesterName }: Props = $props();

	function author(message: AdminTicketMessage) {
		if (message.isMine) return 'You';
		// `author_id` is set null when an account is deleted, so a staff message can outlive
		// the person who wrote it.
		if (message.authorType === 'staff') return message.authorName ?? 'Former staff account';
		return requesterName;
	}

	// Attachments are not rendered *here*: the ticket page renders `AttachmentList` beside the
	// thread, so a second slot inside each message would show every file twice.
</script>

<!--
	No empty state: `openTicket` inserts the first message in the same transaction as the
	ticket, so a thread of length zero cannot exist.
-->
<ol>
	{#each messages as message (message.id)}
		<li class:staff={message.authorType === 'staff'}>
			<header>
				<span class="who">
					<strong>{author(message)}</strong>
					<!-- The side is spelled out as well as tinted, so the two voices stay separable
					     without colour being the only signal. -->
					<span class="side">{message.authorType === 'staff' ? 'Staff' : 'Customer'}</span>
				</span>
				<time datetime={new Date(message.createdAt).toISOString()}>
					{formatDateTime(message.createdAt)}
				</time>
			</header>
			<p>{message.body}</p>
		</li>
	{/each}
</ol>

<style>
	ol {
		list-style: none;
		margin: 0 0 var(--space-6);
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		max-width: var(--measure);
	}

	li {
		padding: var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
	}

	li.staff {
		background: var(--surface);
	}

	header {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: var(--space-3);
		margin-bottom: var(--space-2);
		font-size: var(--text-sm);
	}

	.who {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		min-width: 0;
	}

	.side {
		color: var(--muted);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	time {
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	/* The message is written as plain text and stays plain text — newlines preserved, no
	   markup interpreted, nothing to sanitise because nothing is rendered as HTML. */
	p {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
