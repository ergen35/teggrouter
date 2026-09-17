<script lang="ts">
	import Badge from '#lib/components/ui/Badge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import Table from '#lib/components/ui/Table.svelte';
	import { toasts } from '#lib/components/ui/toasts.svelte';
	import SystemMessageForm from '#lib/components/admin/SystemMessageForm.svelte';
	import {
		listSystemMessages,
		setSystemMessageActive,
		type MessageOverlap,
		type SystemMessageKind,
		type SystemMessageRow,
		type SystemMessageState,
		type SystemMessageVariant
	} from '#lib/remote/admin-announcements.remote';

	/*
	 * Awaited in a `$derived`, not in an `{#await}` block: both the form and the on/off command
	 * refresh this query from the server, and an `{#await}` resolves once — the table would go on
	 * showing the state that was replaced.
	 */
	const list = $derived(await listSystemMessages());

	const liveBanner = $derived(
		list.items.find((item) => item.kind === 'banner' && item.state === 'live') ?? null
	);
	const livePopup = $derived(
		list.items.find((item) => item.kind === 'popup' && item.state === 'live') ?? null
	);

	/** The row awaiting confirmation. Holding the row, not the id, lets the dialog name it. */
	let pendingRow = $state<SystemMessageRow | null>(null);
	/** Separate from `pendingRow`: `Dialog` binds a boolean, and Escape has to write somewhere. */
	let confirming = $state(false);
	let working = $state(false);

	/**
	 * Whether turning `pendingRow` on would put it on screen today. The server gates the switch-off
	 * of the message it replaces on exactly this, so the sentence in the dialog has to be read
	 * from the same condition rather than from `isActive` alone.
	 */
	const wouldBeLive = $derived.by(() => {
		if (!pendingRow) return false;
		const now = Date.now();
		if (pendingRow.startsAt && pendingRow.startsAt.getTime() > now) return false;
		if (pendingRow.endsAt && pendingRow.endsAt.getTime() <= now) return false;
		return true;
	});

	/** The message this one would replace, named in the dialog rather than described. */
	const displaced = $derived(
		!pendingRow || !wouldBeLive ? null : pendingRow.kind === 'banner' ? liveBanner : livePopup
	);

	const WHERE_LABELS: Record<SystemMessageKind, string> = { banner: 'Banner', popup: 'Popup' };

	const TONE_LABELS: Record<SystemMessageVariant, string> = {
		info: 'Info',
		warning: 'Warning',
		critical: 'Critical'
	};

	const STATE_LABELS: Record<SystemMessageState, string> = {
		live: 'Live',
		scheduled: 'Scheduled',
		ended: 'Ended',
		off: 'Off'
	};

	/**
	 * Windows are typed as UTC in the form and stored as UTC, so they are read back as UTC. The
	 * shared `formatDateTime` renders in the viewer's zone and marks it nowhere, which would put
	 * a different clock in this column than in the box the admin typed into. Matches the
	 * formatter in `SystemMessageForm`: the two describe the same instants and have to agree.
	 */
	const UTC_MINUTE = new Intl.DateTimeFormat('en-GB', {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
		timeZone: 'UTC'
	});

	const formatUtc = (value: Date) => `${UTC_MINUTE.format(value)} UTC`;

	function windowCell(row: SystemMessageRow): string {
		// One zone marker for a pair: both ends are the same clock, and repeating it doubles a
		// cell that already carries two dates.
		if (row.startsAt && row.endsAt) {
			return `${UTC_MINUTE.format(row.startsAt)} – ${formatUtc(row.endsAt)}`;
		}
		if (row.startsAt) return `From ${formatUtc(row.startsAt)}`;
		if (row.endsAt) return `Until ${formatUtc(row.endsAt)}`;
		return 'Always';
	}

	function overlapWindow(overlap: MessageOverlap): string {
		if (overlap.from && overlap.to) {
			return `, from ${UTC_MINUTE.format(overlap.from)} until ${formatUtc(overlap.to)}`;
		}
		if (overlap.from) return `, from ${formatUtc(overlap.from)} onwards`;
		if (overlap.to) return `, until ${formatUtc(overlap.to)}`;
		return '';
	}

	function ask(row: SystemMessageRow) {
		pendingRow = row;
		confirming = true;
	}

	/*
	 * No dialog in front of this one: turning a message off is reversible and takes something
	 * away from the page rather than putting something in front of every visitor. A confirmation
	 * here would only train people to click through the one that matters.
	 */
	async function turnOff(row: SystemMessageRow) {
		working = true;
		try {
			await setSystemMessageActive({ id: row.id, active: false });
			toasts.show(`“${row.title}” is off.`, 'success');
		} catch {
			toasts.show('That could not be changed. Try again.', 'danger');
		} finally {
			working = false;
		}
	}

	async function confirmOn() {
		if (!pendingRow) return;
		const title = pendingRow.title;
		working = true;

		try {
			const result = await setSystemMessageActive({ id: pendingRow.id, active: true });
			confirming = false;
			// Named from what came back, not from what the page believed: the row it displaced is
			// whatever was live at the instant of the write.
			toasts.show(
				result.turnedOff
					? `“${title}” is live. “${result.turnedOff}” was turned off.`
					: `“${title}” is live.`,
				'success'
			);
		} catch {
			// Kept open: the decision has not been carried out, and closing the dialog would look
			// exactly like success.
			toasts.show('That could not be changed. Try again.', 'danger');
		} finally {
			working = false;
		}
	}

	/** Set only when turning this on schedules it rather than showing it. */
	const scheduledStart = $derived(
		pendingRow && !wouldBeLive && pendingRow.startsAt && pendingRow.startsAt.getTime() > Date.now()
			? pendingRow.startsAt
			: null
	);

	/** Set only when the window has already closed, so turning it on shows it to nobody. */
	const endedWindow = $derived(
		pendingRow && !wouldBeLive && !scheduledStart ? pendingRow.endsAt : null
	);

	const dialogTitle = $derived(
		pendingRow ? `Turn on “${pendingRow.title}”?` : 'Turn this message on?'
	);
</script>

<svelte:head><title>System messages — teggrouter admin</title></svelte:head>

<h1>System messages</h1>

<p class="lede">
	A system message is global: one banner or popup shown to everyone, including visitors who are not
	signed in. Nobody receives it in their bell. For a message that lands with named people, use
	<a href="/admin/announcements">announcements</a>.
</p>

<p class="not-wired" role="status">
	A live banner appears above every page, to signed-out visitors as well as signed-in ones. A live
	popup opens once per visitor on the public site and the signed-in app — never over the sign-in
	pages, the admin area, or a page already carrying a critical banner.
</p>

<svelte:boundary>
	{#snippet pending()}
		<Skeleton height="18rem" label="Loading system messages" />
	{/snippet}

	<SystemMessageForm liveBanner={liveBanner?.title ?? null} livePopup={livePopup?.title ?? null} />

	{#if list.overlaps.length > 0}
		<section class="overlaps">
			<h2>Overlapping windows</h2>
			<ul>
				<!-- Keyed on the row ids, not the titles: two messages may share a title, and a
				     duplicate key throws the whole screen away exactly when there is a clash to fix. -->
				{#each list.overlaps as overlap (overlap.kind + overlap.ids.join('|'))}
					{@const first = overlap.titles[0]}
					{@const second = overlap.titles[1]}
					<li>
						Two {overlap.kind}s are set to be live at the same time{overlapWindow(overlap)}: “{first}”
						and “{second}”. Nothing decides between them — turn one off.
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<h2>Messages</h2>

	{#if list.items.length === 0}
		<p class="empty">No system message has been created. Nothing is queued for visitors.</p>
	{:else}
		<Table caption="System messages" hideCaption>
			<thead>
				<tr>
					<th>Message</th>
					<th>Where</th>
					<th>Tone</th>
					<th>Window</th>
					<th>State</th>
					<th><span class="visually-hidden">Actions</span></th>
				</tr>
			</thead>
			<tbody>
				{#each list.items as message (message.id)}
					<tr>
						<td>
							<strong>{message.title}</strong>
							{#if message.body}
								<p class="body">{message.body}</p>
							{/if}
						</td>
						<td>{WHERE_LABELS[message.kind]}</td>
						<td>{TONE_LABELS[message.variant]}</td>
						<td>{windowCell(message)}</td>
						<td>
							<Badge tone={message.state === 'live' ? 'success' : 'neutral'}>
								{STATE_LABELS[message.state]}
							</Badge>
						</td>
						<td class="action">
							{#if message.isActive}
								<Button
									size="sm"
									variant="ghost"
									disabled={working}
									onclick={() => turnOff(message)}
								>
									Turn off<span class="visually-hidden"> {message.title}</span>
								</Button>
							{:else}
								<Button
									size="sm"
									variant="secondary"
									disabled={working}
									onclick={() => ask(message)}
								>
									Turn on<span class="visually-hidden"> {message.title}</span>
								</Button>
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</Table>
	{/if}

	<Dialog bind:open={confirming} title={dialogTitle}>
		<!-- The consequence, named above the control that commits it. -->
		{#if scheduledStart}
			<p>
				Nothing changes today. “{pendingRow?.title}” is set to start on
				{formatUtc(scheduledStart)}, so turning it on now only schedules it. Nothing is turned off
				automatically when it starts — the list above flags the clash if there is one.
			</p>
		{:else if endedWindow}
			<p>
				This message's window closed on {formatUtc(endedWindow)}. Turning it on shows it to nobody,
				and a window cannot be edited here — write a new message instead.
			</p>
		{:else if displaced}
			<p>
				This shows “{pendingRow?.title}” to every visitor, signed in or not. It also turns off the
				{pendingRow?.kind} that is live now, “{displaced.title}”.
			</p>
		{:else}
			<p>This shows “{pendingRow?.title}” to every visitor, signed in or not.</p>
		{/if}

		{#snippet footer()}
			<Button variant="ghost" onclick={() => (confirming = false)} disabled={working}>
				Cancel
			</Button>
			<Button variant="primary" onclick={confirmOn} loading={working}>Turn it on</Button>
		{/snippet}
	</Dialog>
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
		margin-bottom: var(--space-4);
	}

	/* Same treatment as the sandbox notices on /api-keys and /credits/buy: a standing caveat
	   about what this screen does not do yet, not an error. */
	.not-wired {
		max-width: var(--measure);
		margin-bottom: var(--space-6);
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in oklch, var(--warning) 40%, var(--line));
		border-radius: var(--radius-md);
		color: var(--warning);
		font-size: var(--text-sm);
	}

	.empty {
		max-width: var(--measure);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.overlaps {
		margin-bottom: var(--space-6);
	}

	.overlaps ul {
		margin: 0;
		padding-left: var(--space-4);
		max-width: var(--measure);
		color: var(--warning);
		font-size: var(--text-sm);
	}

	.overlaps li + li {
		margin-top: var(--space-2);
	}

	/* The title carries the row; the body is context for it, not a second column. */
	.body {
		margin: var(--space-1) 0 0;
		max-width: var(--measure);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.action {
		text-align: right;
		width: 1%;
		white-space: nowrap;
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
