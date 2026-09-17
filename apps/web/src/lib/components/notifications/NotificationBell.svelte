<script lang="ts">
	import { Bell } from 'lucide-svelte';
	import Popover from '#lib/components/ui/Popover.svelte';
	import NotificationList from './NotificationList.svelte';
	import { listNotifications, markNotificationsRead } from '#lib/remote/notifications.remote';

	let open = $state(false);

	/*
	 * Which rows were unread when the panel opened. Frozen on purpose: opening marks everything
	 * read on the server, so reading `readAt` would erase the "new" marks in the same instant
	 * the reader looks at them — the one moment the marks exist to serve.
	 */
	let newlyRead = $state(new Set<string>());

	// Reactive form: `markNotificationsRead` refreshes this query from the server, and an
	// `{#await}` block would keep showing the badge after the panel had been read.
	const feed = $derived(await listNotifications());

	/*
	 * Opening the panel is the act of reading. The write is deliberately not awaited before the
	 * panel appears — the list is already on screen, and making it wait on a round trip would
	 * be a delay with nothing behind it.
	 */
	function onOpenChange(next: boolean) {
		if (!next) return;
		newlyRead = new Set(feed.items.filter((item) => item.readAt === null).map((item) => item.id));
		if (feed.unread > 0) void markNotificationsRead();
	}

	const label = $derived(
		feed.unread > 0 ? `Notifications, ${feed.unread} unread` : 'Notifications'
	);
</script>

{#snippet trigger()}
	<Bell size={17} aria-hidden="true" />
	{#if feed.unread > 0}
		<!-- The count is in the button's accessible name; this dot would otherwise be read twice. -->
		<span class="dot" aria-hidden="true"></span>
	{/if}
{/snippet}

<Popover bind:open {onOpenChange} {label} {trigger} align="end">
	<div class="panel">
		<h2>Notifications</h2>
		<NotificationList items={feed.items} {newlyRead} />
	</div>
</Popover>

<style>
	.dot {
		position: absolute;
		top: 0.3rem;
		right: 0.3rem;
		width: 0.45rem;
		height: 0.45rem;
		border-radius: 50%;
		background: var(--accent);
	}

	.panel {
		width: min(22rem, calc(100vw - 2rem));
	}

	h2 {
		margin: 0;
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid var(--line);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}
</style>
