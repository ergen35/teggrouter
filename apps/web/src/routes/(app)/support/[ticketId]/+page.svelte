<script lang="ts">
	import { page } from '$app/state';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import AttachmentList from '#lib/components/support/AttachmentList.svelte';
	import MessageComposer from '#lib/components/support/MessageComposer.svelte';
	import TicketStatusBadge from '#lib/components/support/TicketStatusBadge.svelte';
	import TicketThread from '#lib/components/support/TicketThread.svelte';
	import { getAttachmentStorage, listTicketAttachments } from '#lib/remote/attachments.remote';
	import { getTicket, replyToTicket } from '#lib/remote/support.remote';

	const ticketId = $derived(page.params.ticketId!);

	/*
	 * Awaited in `$derived`, not in `{#await}`: `replyToTicket` refreshes all three of these
	 * from the server and only the reactive form picks that up. An `{#await}` resolves once and
	 * would leave the reply — and the file that came with it — off the end of the page.
	 */
	const ticket = $derived(await getTicket(ticketId));
	const attachments = $derived(await listTicketAttachments(ticketId));
	const storage = $derived(await getAttachmentStorage());
</script>

<!--
	A fixed title: `<svelte:head>` cannot sit inside a block, and the subject is only known
	once the thread resolves. The subject is the page's `<h1>`, which is where it is read.
-->
<svelte:head><title>Support ticket — teggrouter</title></svelte:head>

<p class="back"><a href="/support">← All tickets</a></p>

<svelte:boundary>
	{#snippet pending()}
		<Skeleton height="14rem" label="Loading the conversation" />
	{/snippet}

	<header class="head">
		<h1>{ticket.subject}</h1>
		<TicketStatusBadge status={ticket.status} />
	</header>

	<TicketThread messages={ticket.messages} viewerIs="user" />

	<AttachmentList {attachments} viewerIs="user" />

	<MessageComposer
		form={replyToTicket}
		{ticketId}
		side="user"
		storage={storage.driver}
		consequence={ticket.status === 'closed'
			? 'This ticket is closed. Replying reopens it.'
			: undefined}
	/>
</svelte:boundary>

<style>
	.back {
		font-size: var(--text-sm);
		margin-bottom: var(--space-4);
	}

	.head {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin-bottom: var(--space-6);
	}

	h1 {
		font-size: var(--text-lg);
		margin: 0;
	}
</style>
