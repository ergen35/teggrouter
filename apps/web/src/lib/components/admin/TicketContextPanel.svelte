<script lang="ts">
	import { formatCredits } from '#lib/utils/credits';
	import { formatDate, formatDateTime } from '#lib/utils/dates';
	import { getTicketUserContext } from '#lib/remote/admin-support.remote';

	type Props = {
		ticketId: string;
		/** Sent alongside the ticket so the server can compare the two — see §6.2 in the query. */
		userId: string;
		viewerRole: 'admin' | 'moderator';
	};

	let { ticketId, userId, viewerRole }: Props = $props();

	/*
	 * This component awaits its own query, so the `<svelte:boundary>` that covers it belongs
	 * to the caller: a boundary written in here cannot catch this component's own suspension.
	 */
	const context = $derived(await getTicketUserContext({ ticketId, userId }));

	const ageDays = $derived(
		Math.floor((Date.now() - new Date(context.user.createdAt).getTime()) / 86_400_000)
	);

	/** "today" rather than "0 days ago", which reads like a bug in the panel. */
	function age(days: number) {
		if (days === 0) return 'today';
		return `${days} ${days === 1 ? 'day' : 'days'} ago`;
	}
</script>

<aside>
	<h2>About this customer</h2>

	<dl>
		<dt>Name</dt>
		<dd>{context.user.name}</dd>

		<dt>Email</dt>
		<dd class="email">{context.user.email}</dd>

		<dt>Account created</dt>
		<dd>{formatDate(context.user.createdAt)} · {age(ageDays)}</dd>

		<dt>Current balance</dt>
		<dd>{formatCredits(context.balance)} credits</dd>
	</dl>

	<h3>Last {context.usage.days} days</h3>

	{#if context.usage.requests === 0}
		<p class="quiet">No requests in the last {context.usage.days} days.</p>
	{:else}
		<dl class="compact">
			<dt>Requests</dt>
			<dd>{context.usage.requests.toLocaleString('en-US')}</dd>

			<dt>Credits spent</dt>
			<dd>{formatCredits(context.usage.credits)}</dd>

			<dt>Failed</dt>
			<dd>{context.usage.errors.toLocaleString('en-US')}</dd>

			{#if context.usage.lastRequestAt}
				<dt>Last request</dt>
				<dd>{formatDateTime(context.usage.lastRequestAt)}</dd>
			{/if}
		</dl>

		{#if context.usage.unbilled > 0}
			<!--
				§8.1bis: `cost_credits` is null when a request failed or its tier could not be
				resolved. Saying so is the difference between a small total and a total that
				implies the meter is not working.
			-->
			<p class="quiet">
				{context.usage.unbilled} of those requests carried no cost and
				{context.usage.unbilled === 1 ? 'was' : 'were'} not charged — each either failed, or its tier
				could not be resolved.
			</p>
		{/if}

		{#if context.usage.topModels.length > 0}
			<h3>Most used models</h3>
			<ul>
				{#each context.usage.topModels as model (model.model)}
					<li>
						<span class="model">{model.displayName ?? model.model}</span>
						<span class="quiet">
							{model.requests.toLocaleString('en-US')}
							{model.requests === 1 ? 'request' : 'requests'} ·
							{formatCredits(model.credits)} credits
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}

	{#if viewerRole === 'admin'}
		<p class="more"><a href="/admin/users/{context.user.id}">Open the full user record</a></p>
	{:else}
		<!-- No link for a moderator: /admin/users is admin-only, so it would 404 on them and
		     advertise a page they cannot have. -->
		<p class="quiet">Visible while this ticket is open. Moderators have no user directory.</p>
	{/if}

	<!--
		Deliberately absent: ban and unban, payment history, prompt or response content. §6.2
		gives a moderator the profile, the balance and the usage of the ticket's author and
		nothing else, and an admin who needs more has /admin/users — a page a moderator cannot
		reach. A panel is the wrong place to grow a second, quieter admin surface.

		No chart either: a `BarChart` of a pre-launch account draws thirty empty days and says
		less than the sentence above it.
	-->
</aside>

<style>
	aside {
		padding: var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: var(--surface);
	}

	/* Follows the thread down on a wide screen; on a narrow one the panel is simply the last
	   thing on the page, and sticking it would pin it over the composer. */
	@media (min-width: 64.0625rem) {
		aside {
			position: sticky;
			top: var(--space-5);
		}
	}

	h2 {
		font-size: var(--text-md);
		margin: 0 0 var(--space-4);
	}

	h3 {
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
		margin: var(--space-5) 0 var(--space-2);
	}

	dl {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	dl.compact {
		gap: var(--space-2);
	}

	dt {
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	dd {
		margin: 0;
		font-size: var(--text-base);
	}

	.email {
		font-family: var(--font-mono);
		font-size: var(--text-sm);
		overflow-wrap: anywhere;
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.model {
		display: block;
		font-size: var(--text-sm);
		overflow-wrap: anywhere;
	}

	.quiet {
		margin: var(--space-3) 0 0;
		color: var(--muted);
		font-size: var(--text-sm);
	}

	li .quiet {
		display: block;
		margin: 0;
		font-size: var(--text-xs);
	}

	.more {
		margin: var(--space-5) 0 0;
		font-size: var(--text-sm);
	}
</style>
