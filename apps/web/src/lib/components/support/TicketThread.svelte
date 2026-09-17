<script lang="ts">
	import { formatDateTime } from '#lib/utils/dates';
	import type { TicketMessage } from '#lib/remote/support.remote';

	type Props = {
		messages: TicketMessage[];
		/** Which side the reader is on, so "you" lands on the right author. */
		viewerIs: 'user' | 'staff';
	};

	let { messages, viewerIs }: Props = $props();

	const author = (type: 'user' | 'staff') =>
		type === viewerIs ? 'You' : type === 'staff' ? 'teggrouter support' : 'The customer';
</script>

<!--
	An ordered list, not a stack of bubbles: a support thread is read start to finish, and the
	sequence is the information. Staff messages take the tinted surface so the two voices are
	separable at a glance without colour being the only signal — the name says it too.
-->
<ol>
	{#each messages as message (message.id)}
		<li class:staff={message.authorType === 'staff'}>
			<header>
				<strong>{author(message.authorType)}</strong>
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

	time {
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	/* The message is written as plain text and stays plain text — newlines preserved, no
	   markup interpreted, nothing to sanitise because nothing is rendered as HTML. */
	p {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
