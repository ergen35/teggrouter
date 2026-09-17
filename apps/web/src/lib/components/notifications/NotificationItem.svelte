<script lang="ts">
	import { formatDate } from '#lib/utils/dates';
	import type { Notification } from '#lib/remote/notifications.remote';

	type Props = {
		notification: Notification;
		/** Unread when the panel was opened, which is not the same as unread now. */
		isNew: boolean;
	};

	let { notification, isNew }: Props = $props();
</script>

<li class:unread={isNew}>
	<p class="title">{notification.title}</p>
	{#if notification.body}
		<p class="body">{notification.body}</p>
	{/if}
	<time datetime={new Date(notification.createdAt).toISOString()}>
		{formatDate(notification.createdAt)}
	</time>
</li>

<style>
	li {
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid var(--line);
	}

	li:last-child {
		border-bottom: 0;
	}

	/*
	 * Unread is marked with a rule down the side rather than with a coloured background: the
	 * panel is read top to bottom, and a stack of tinted blocks says "look here" about all of
	 * them at once, which is the same as saying it about none.
	 */
	.unread {
		box-shadow: inset 2px 0 0 var(--accent);
	}

	.title {
		margin: 0;
		font-size: var(--text-sm);
		font-weight: 500;
	}

	.body {
		margin: var(--space-1) 0 0;
		color: var(--muted);
		font-size: var(--text-sm);
	}

	time {
		display: block;
		margin-top: var(--space-1);
		color: var(--muted);
		font-size: var(--text-xs);
	}
</style>
