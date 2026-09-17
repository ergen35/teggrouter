<script lang="ts">
	import NotificationItem from './NotificationItem.svelte';
	import type { Notification } from '#lib/remote/notifications.remote';

	type Props = {
		items: Notification[];
		/** Ids that were unread when the panel opened; see `NotificationBell`. */
		newlyRead: Set<string>;
	};

	let { items, newlyRead }: Props = $props();
</script>

{#if items.length === 0}
	<p class="empty">Nothing yet. Purchases, credit adjustments and announcements appear here.</p>
{:else}
	<ul>
		{#each items as notification (notification.id)}
			<NotificationItem {notification} isNew={newlyRead.has(notification.id)} />
		{/each}
	</ul>
{/if}

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		max-height: 24rem;
		overflow-y: auto;
	}

	.empty {
		margin: 0;
		padding: var(--space-4);
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
