<script lang="ts">
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import Table from '#lib/components/ui/Table.svelte';
	import AnnouncementComposer from '#lib/components/admin/AnnouncementComposer.svelte';
	import { listAnnouncements } from '#lib/remote/admin-announcements.remote';
	import { formatDateTime } from '#lib/utils/dates';

	/*
	 * Awaited in a `$derived`, not in an `{#await}` block: `sendAnnouncement` refreshes this
	 * query from the server, and an `{#await}` resolves once — the table would keep showing the
	 * list as it stood before the announcement that was just sent.
	 *
	 * Read only inside the admin branch below, so a moderator never triggers the 403 that
	 * `requireAdminActor()` owes them.
	 */
	const sent = $derived(await listAnnouncements());
</script>

<svelte:head><title>Announcements — teggrouter admin</title></svelte:head>

<h1>Announcements</h1>

<p class="lede">
	An announcement is personal. Each recipient gets one notification in their own bell, and nothing
	appears on the public site. For a banner every visitor sees, signed in or not, use
	<a href="/admin/system-messages">system messages</a>.
</p>

<AnnouncementComposer />

<h2>Sent</h2>

<svelte:boundary>
	{#snippet pending()}
		<Skeleton height="10rem" label="Loading sent announcements" />
	{/snippet}

	{#if sent.length === 0}
		<p class="empty">
			No announcement has been sent yet. The ones you send appear here with how many people have
			opened their notifications since.
		</p>
	{:else}
		<p class="note">
			<!-- `listAnnouncements` stops at 50, so past that the count is the cap and not a total.
			     Saying "50 announcements" forever would be a figure this page invented. -->
			{#if sent.length === 50}
				The 50 most recent announcements, newest first.
			{:else}
				{sent.length}
				{sent.length === 1 ? 'announcement' : 'announcements'}, newest first.
			{/if}
			“Read” counts recipients who opened their notification panel after this arrived — opening the panel
			marks everything in it read, so it is a sign of attention rather than proof this one was read.
		</p>

		<Table caption="Announcements already sent" hideCaption>
			<thead>
				<tr>
					<th>Announcement</th>
					<th data-numeric>Recipients</th>
					<th data-numeric>Read</th>
					<th>Sent</th>
				</tr>
			</thead>
			<tbody>
				{#each sent as announcement (announcement.id)}
					<tr>
						<td>
							<strong>{announcement.title}</strong>
							{#if announcement.body}
								<p class="body">{announcement.body}</p>
							{/if}
						</td>
						<td data-numeric>{announcement.recipients}</td>
						<td data-numeric>{announcement.read}</td>
						<td>{formatDateTime(announcement.sentAt)}</td>
					</tr>
				{/each}
			</tbody>
		</Table>
	{/if}
</svelte:boundary>

<style>
	h1 {
		margin-bottom: var(--space-3);
	}

	h2 {
		margin-bottom: var(--space-3);
		font-size: var(--text-md);
	}

	.lede {
		max-width: var(--measure);
		color: var(--muted);
		margin-bottom: var(--space-6);
	}

	.empty,
	.note {
		max-width: var(--measure);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.note {
		margin-bottom: var(--space-4);
	}

	/* The title carries the row; the body is context for it, not a second column. */
	.body {
		margin: var(--space-1) 0 0;
		max-width: var(--measure);
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
