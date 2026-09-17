<script lang="ts">
	import { page } from '$app/state';
	import AdminTicketThread from '#lib/components/admin/AdminTicketThread.svelte';
	import TicketContextPanel from '#lib/components/admin/TicketContextPanel.svelte';
	import AttachmentList from '#lib/components/support/AttachmentList.svelte';
	import MessageComposer from '#lib/components/support/MessageComposer.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import { toasts } from '#lib/components/ui/toasts.svelte';
	import { formatDate, formatDateTime } from '#lib/utils/dates';
	import { getAttachmentStorage, listTicketAttachments } from '#lib/remote/attachments.remote';
	import {
		assignTicketToMe,
		clearTicketEscalation,
		escalateTicket,
		getAdminTicket,
		listStaffAccounts,
		reassignTicket,
		replyToTicketAsStaff,
		setTicketStatus,
		unassignTicket,
		type AdminTicket,
		type StaffAccount,
		type TicketStatus
	} from '#lib/remote/admin-support.remote';

	let { data } = $props();

	const ticketId = $derived(page.params.ticketId!);

	/*
	 * Awaited in a `$derived` rather than in an `{#await}` block: the reply form and all four
	 * commands below refresh these queries, and only the reactive form picks that up. An
	 * `{#await}` resolves once, so the thread would keep showing the state the ticket was in
	 * before the action that was just taken — and a file that has just been attached would be
	 * missing from the table while the message it came with sits above it.
	 */
	const ticket = $derived(await getAdminTicket(ticketId));
	const attachments = $derived(await listTicketAttachments(ticketId));
	const storage = $derived(await getAttachmentStorage());

	/*
	 * Only an admin may read the staff list, and a moderator calling it would take a 403
	 * through the boundary and blank the page. The short circuit means the request is never
	 * sent.
	 */
	const staff: StaffAccount[] = $derived(data.role === 'admin' ? await listStaffAccounts() : []);

	/* The list page carries the reasoning for these labels; the short version is that the
	   shared `TicketStatusBadge` is written for the customer, where `pending` means "needs
	   your reply". Once somebody owns `#lib/components/support/`, a `StaffTicketStatusBadge`
	   belongs there — this slice may not add files to that directory. */
	const STATUS_LABELS: Record<TicketStatus, string> = {
		open: 'Open',
		pending: 'Waiting on customer',
		closed: 'Closed'
	};

	/** The escalation dialog. */
	let reporting = $state(false);
	/** Any command in flight; every control waits on the one that is running. */
	let working = $state(false);

	/*
	 * The select starts on whoever holds the ticket and goes back to tracking the server once a
	 * change has been saved — otherwise a successful reassignment leaves the control showing a
	 * choice that is now the old one.
	 *
	 * The choice carries the ticket it was made on. Kit reuses this component across two URLs of
	 * the same route, so an unsaved selection would otherwise follow the reader to the next
	 * ticket: a destination nobody picked for it, with `Save assignment` already enabled.
	 */
	let choice = $state<{ ticketId: string; staffId: string } | null>(null);
	const heldBy = $derived(ticket.assignee?.id ?? '');
	const chosen = $derived(choice?.ticketId === ticketId ? choice.staffId : heldBy);

	/*
	 * `listStaffAccounts` leaves out banned accounts and accounts whose role no longer parses,
	 * and a ticket assigned before that happened still names one. The select has to show the
	 * holder anyway or it renders blank under a sentence that names them.
	 */
	const holderIsStaff = $derived(heldBy === '' || staff.some((member) => member.id === heldBy));

	const nameOf = (id: string) => staff.find((member) => member.id === id)?.name ?? 'that account';

	async function run(action: () => Promise<unknown>, done: string, failed: string) {
		working = true;
		try {
			await action();
			toasts.show(done, 'success');
			return true;
		} catch {
			toasts.show(failed, 'danger');
			return false;
		} finally {
			working = false;
		}
	}

	const closeTicket = () =>
		run(
			() => setTicketStatus({ ticketId, status: 'closed' }),
			'Ticket closed.',
			'The ticket could not be closed. Try again.'
		);

	const reopenTicket = () =>
		run(
			() => setTicketStatus({ ticketId, status: 'open' }),
			'Ticket reopened.',
			'The ticket could not be reopened. Try again.'
		);

	const clearReport = () =>
		run(
			() => clearTicketEscalation({ ticketId }),
			'Report cleared.',
			'The report could not be cleared. Try again.'
		);

	const assignToMe = () =>
		run(
			() => assignTicketToMe({ ticketId }),
			'Assigned to you.',
			'The ticket could not be assigned. Try again.'
		);

	async function report() {
		const reported = await run(
			() => escalateTicket({ ticketId }),
			'Reported to an admin.',
			'The report did not go through. Try again.'
		);

		// Left open on failure: closing the dialog would look exactly like success.
		if (reported) reporting = false;
	}

	/** Who holds it now, and what saving would do, with the real names in it. */
	function holderSentence(current: AdminTicket, target: string) {
		const holder = current.assignedToMe
			? 'You hold this ticket right now.'
			: current.assignee
				? `${current.assignee.name} holds this ticket right now.`
				: 'Nobody holds this ticket right now.';

		// A holder the staff list no longer carries has been banned or has lost the role, so the
		// ticket is sitting with somebody who cannot answer it. That belongs in the sentence the
		// decision is made on, not only in the select under it.
		const stranded = holderIsStaff ? '' : ' That account cannot take tickets any more.';

		if (target === (current.assignee?.id ?? '')) return `${holder}${stranded}`;

		const to = target === '' ? 'nobody' : nameOf(target);
		return `${holder}${stranded} Saving hands it to ${to}. Nobody is notified, and ${current.requester.name} sees nothing.`;
	}

	async function saveAssignment() {
		const target = chosen;
		const done = await run(
			() =>
				target === ''
					? unassignTicket({ ticketId })
					: reassignTicket({ ticketId, staffId: target }),
			target === '' ? 'Ticket unassigned.' : `Assigned to ${nameOf(target)}.`,
			'The assignment was not changed. Try again.'
		);

		if (done) choice = null;
	}

	/** What sending will do, named before the button that does it. */
	function sendingSentence(current: AdminTicket) {
		const state =
			current.status === 'closed'
				? 'This ticket is closed. Sending a reply reopens it as “Waiting on customer”.'
				: 'Sending moves the ticket to “Waiting on customer”.';

		if (current.assignedToMe) return state;
		if (current.assignee) return `${state} It stays assigned to ${current.assignee.name}.`;
		return `${state} Nobody has claimed it, so sending assigns it to you.`;
	}
</script>

<!--
	A fixed title: `<svelte:head>` cannot sit inside a block, and the subject is only known
	once the thread resolves. The subject is the page's `<h1>`, which is where it is read.
-->
<svelte:head><title>Support ticket — teggrouter admin</title></svelte:head>

<p class="back"><a href="/admin/support">← Support queue</a></p>

<svelte:boundary>
	{#snippet pending()}
		<Skeleton height="18rem" label="Loading the conversation" />
	{/snippet}

	<header class="head">
		<h1>{ticket.subject}</h1>
		<Badge>{STATUS_LABELS[ticket.status]}</Badge>
		{#if ticket.escalatedAt}
			<Badge tone="danger">Reported to an admin</Badge>
		{/if}
	</header>

	<p class="meta">
		Opened by {ticket.requester.name} ({ticket.requester.email}) on {formatDate(ticket.createdAt)}.
		Last activity {formatDateTime(ticket.updatedAt)}.
		{#if ticket.assignedToMe}
			Assigned to you.
		{:else if ticket.assignee}
			Assigned to {ticket.assignee.name}.
		{:else}
			Nobody has claimed this ticket.
		{/if}
	</p>

	<div class="layout">
		<div class="main">
			<!-- Every control is preceded by the sentence that names what it does, with the real
			     name in it rather than the idea of one. -->
			<div class="actions">
				<div class="action">
					{#if ticket.status === 'closed'}
						<p class="consequence">Reopening puts this ticket back in the open queue.</p>
						<Button onclick={reopenTicket} loading={working}>Reopen ticket</Button>
					{:else}
						<p class="consequence">
							Closing tells {ticket.requester.name} the conversation is finished. They can still reply,
							and a reply reopens it.
						</p>
						<Button onclick={closeTicket} loading={working}>Close ticket</Button>
					{/if}
				</div>

				{#if data.role === 'admin'}
					<div class="action">
						<!-- The sentence names the current holder before anything moves, which is the
						     whole point of the control: reassigning is not destructive, but doing it to a
						     ticket somebody else is mid-answer on is. -->
						<p class="consequence">{holderSentence(ticket, chosen)}</p>

						<div class="assign">
							<label class="field">
								<span>Assign to</span>
								<select
									value={chosen}
									disabled={working}
									onchange={(event) => (choice = { ticketId, staffId: event.currentTarget.value })}
								>
									{#if !holderIsStaff}
										<!-- Disabled, because it is a state to be moved out of rather than one to
										     be chosen. Picking anything else enables the save. -->
										<option value={heldBy} disabled>
											{ticket.assignee?.name} — cannot take tickets any more
										</option>
									{/if}
									<option value="">Nobody — leave it unclaimed</option>
									{#each staff as member (member.id)}
										<option value={member.id}>
											{member.name} ({member.email}) — {member.role === 'admin'
												? 'Admin'
												: 'Moderator'}
										</option>
									{/each}
								</select>
							</label>

							<Button
								size="sm"
								onclick={saveAssignment}
								loading={working}
								disabled={chosen === heldBy}
							>
								Save assignment
							</Button>

							{#if !ticket.assignedToMe}
								<Button size="sm" variant="ghost" onclick={assignToMe} loading={working}>
									Assign to me
								</Button>
							{/if}
						</div>
					</div>
				{/if}

				{#if ticket.escalatedAt}
					<div class="action">
						{#if data.role === 'admin'}
							<p class="consequence">
								Clearing the report removes the flag from the queue. The moderator who reported it
								is not notified.
							</p>
							<Button onclick={clearReport} loading={working}>Clear the report</Button>
						{:else}
							<!-- Read-only, and deliberately impersonal: the schema records when a ticket was
							     reported, not by whom, so this must not claim it was you. -->
							<p class="consequence">
								Reported to an admin on {formatDateTime(ticket.escalatedAt)}. Only an admin can
								clear it.
							</p>
						{/if}
					</div>
				{:else if data.role === 'moderator'}
					<div class="action">
						<p class="consequence">
							You cannot ban an account. Reporting hands the ticket to an admin. Nobody can refund
							credits — they are non-refundable for any reason, whoever is asking.
						</p>
						<Button onclick={() => (reporting = true)}>Report to an admin</Button>
					</div>
				{/if}
			</div>

			<h2>Conversation</h2>
			<p class="visibility">
				Everything here is visible to {ticket.requester.name} on their own support page — messages and
				files alike. There are no private notes.
			</p>

			<AdminTicketThread messages={ticket.messages} requesterName={ticket.requester.name} />

			<AttachmentList {attachments} viewerIs="staff" requesterName={ticket.requester.name} />

			<MessageComposer
				form={replyToTicketAsStaff}
				{ticketId}
				side="staff"
				storage={storage.driver}
				consequence={sendingSentence(ticket)}
				note={`${ticket.requester.name} is not emailed. They see this the next time they open their support page.`}
			/>
		</div>

		<!--
			Its own boundary: the panel runs a heavier aggregate than the thread and must not
			hold it back, and a boundary inside a component cannot catch that component's own
			suspension — the caller has to supply it.
		-->
		<svelte:boundary>
			{#snippet pending()}
				<Skeleton height="18rem" label="Loading the customer's account" />
			{/snippet}

			<TicketContextPanel {ticketId} userId={ticket.requester.id} viewerRole={data.role} />
		</svelte:boundary>
	</div>

	<Dialog bind:open={reporting} title="Report this ticket to an admin?">
		<p>
			This flags the ticket for an admin in the support queue. You cannot clear the flag yourself —
			only an admin can. {ticket.requester.name} sees nothing: no message is added to the thread, and
			no email is sent.
		</p>

		{#snippet footer()}
			<Button variant="ghost" onclick={() => (reporting = false)} disabled={working}>Cancel</Button>
			<Button variant="primary" onclick={report} loading={working}>Report to an admin</Button>
		{/snippet}
	</Dialog>
</svelte:boundary>

<style>
	.back {
		font-size: var(--text-sm);
		margin-bottom: var(--space-4);
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		margin-bottom: var(--space-2);
	}

	h1 {
		font-size: var(--text-lg);
		margin: 0;
	}

	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-2);
	}

	.meta {
		max-width: var(--measure);
		margin-bottom: var(--space-6);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 20rem;
		gap: var(--space-6);
		align-items: start;
	}

	/* One column before the panel starts squeezing the thread into a gutter. */
	@media (max-width: 64rem) {
		.layout {
			grid-template-columns: 1fr;
		}
	}

	.actions {
		display: flex;
		flex-direction: column;
		/* Between groups, not between a sentence and the control it describes — the two have
		   to read as one thing. */
		gap: var(--space-5);
		max-width: var(--measure);
		padding-bottom: var(--space-5);
		margin-bottom: var(--space-5);
		border-bottom: 1px solid var(--line);
	}

	.action {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
	}

	.consequence {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-sm);
	}

	/* The select and its buttons read as one row; wrapping keeps them together on a narrow
	   screen rather than leaving a button stranded under the control. */
	.assign {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: flex-end;
	}

	/* Copied from the queue page, so the two assignment controls look like one product. */
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.field span {
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	select {
		height: 2.375rem;
		padding: 0 var(--space-2);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: var(--text-sm);
		max-width: 20rem;
	}

	.visibility {
		max-width: var(--measure);
		margin-bottom: var(--space-5);
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
