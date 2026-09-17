<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import {
		previewAnnouncementAudience,
		sendAnnouncement,
		type AudienceScope
	} from '#lib/remote/admin-announcements.remote';

	const titleField = $derived(sendAnnouncement.fields.title);
	const bodyField = $derived(sendAnnouncement.fields.body);
	const scopeField = $derived(sendAnnouncement.fields.scope);
	const emailsField = $derived(sendAnnouncement.fields.emails);

	const AUDIENCES = [
		{ id: 'everyone', label: 'Everyone', hint: 'Every account that is not suspended.' },
		{
			id: 'with_balance',
			label: 'Accounts with credits left',
			hint: 'Accounts whose balance is above zero.'
		},
		{
			id: 'emails',
			label: 'Specific email addresses',
			hint: 'Only the accounts you name below.'
		}
	] as const;

	/*
	 * `field.value()` tracks what is typed — the same thing that drives the selected-pack
	 * highlight on /credits/buy — so the preview follows the form without a second copy of the
	 * state to keep in step.
	 */
	const scope = $derived((scopeField.value() ?? 'everyone') as AudienceScope);
	const emails = $derived(emailsField.value() ?? '');

	/*
	 * Debounced: the preview counts rows in the database, and a keystroke is not a question worth
	 * asking it.
	 */
	let settled = $state('');
	$effect(() => {
		const current = emails;
		const timer = setTimeout(() => (settled = current), 400);
		return () => clearTimeout(timer);
	});

	const audience = $derived({ scope, ...(scope === 'emails' ? { emails: settled } : {}) });

	/**
	 * The server's split and de-duplication, without its address check — near enough to agree with
	 * it on any list a person actually pastes, and deliberately only the cheap half: a second copy
	 * of the email rule here would be a third place for that rule to drift.
	 */
	function entryCount(raw: string): number {
		const parts = raw
			.split(/[\s,;]+/)
			.map((part) => part.trim().toLowerCase())
			.filter(Boolean);
		return new Set(parts).size;
	}

	/*
	 * Counted here as well as on the server, because the server's answer has to travel back: Kit
	 * puts a query's argument in the request URL, and a few hundred addresses is a URL longer than
	 * the proxies in front of this will carry. The request fails, and the admin reads "could not
	 * be counted" instead of the one sentence that says what to do about it. The server rule still
	 * decides every list that does reach it.
	 */
	const pasted = $derived(scope === 'emails' ? entryCount(settled) : 0);
	const overLimit = $derived(pasted > 100);

	/** One sentence for the ceiling, whether it is caught here or on the server. */
	const OVER_LIMIT = 'That is more than 100 addresses. Nothing is sent until the list is smaller.';

	/** Nothing pasted yet is not a question either — it has one answer, and it is zero. */
	const askable = $derived(scope !== 'emails' || settled.trim() !== '');

	const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
</script>

<h2>Write an announcement</h2>

<form {...sendAnnouncement}>
	<div class="field">
		<label for="ann-title">Title</label>
		<input
			{...titleField.as('text')}
			id="ann-title"
			class="text-input"
			maxlength="120"
			autocomplete="off"
		/>
	</div>

	<div class="field">
		<label for="ann-body">Message (optional)</label>
		<textarea {...bodyField.as('text')} id="ann-body" rows="4" maxlength="2000"></textarea>
		<p class="hint">Plain text, shown exactly as written. Links are not turned into links.</p>
	</div>

	<fieldset>
		<legend>Who receives it</legend>
		{#each AUDIENCES as option (option.id)}
			<label class="option">
				<!--
					Spread first, then the default. Nothing preselected means the first submit fails
					validation on a choice the form never asked anyone to make.
				-->
				<input {...scopeField.as('radio', option.id)} checked={scope === option.id} />
				<span class="option-name">{option.label}</span>
				<span class="option-hint">{option.hint}</span>
			</label>
		{/each}
	</fieldset>

	{#if scope === 'emails'}
		<div class="field">
			<label for="ann-emails">Email addresses</label>
			<textarea {...emailsField.as('text')} id="ann-emails" rows="4" maxlength="8000"></textarea>
			<p class="hint">One per line, or separated by commas. Up to 100 at a time.</p>
		</div>
	{/if}

	{#snippet commit(recipients: number | null, blocked: string | null)}
		{#each sendAnnouncement.fields.allIssues() ?? [] as issue (issue.message)}
			<p class="issue" role="alert">{issue.message}</p>
		{/each}

		<!--
			The consequence sits immediately above the control that commits it, with the figure the
			audience resolves to right now. The send re-resolves it server-side, which is why the
			sentence says "at the moment you press the button" rather than promising this number.
		-->
		{#if blocked}
			<p class="warning">{blocked}</p>
		{:else if recipients === 0}
			<p class="warning">Nothing to send: this audience matches no account.</p>
		{:else}
			<p class="warning">
				Sending writes a notification to every account matching this audience at the moment you
				press the button{#if recipients !== null}&nbsp;— {recipients} today{/if}. It cannot be
				unsent, edited or recalled; the only correction is a second announcement.
			</p>
		{/if}

		<Button
			variant="primary"
			type="submit"
			loading={Boolean(sendAnnouncement.pending)}
			disabled={blocked !== null || recipients === null || recipients === 0}
		>
			{#if recipients === null}
				Send announcement
			{:else}
				Send to {recipients} {plural(recipients, 'account', 'accounts')}
			{/if}
		</Button>
	{/snippet}

	{#if overLimit}
		<!-- Answered without asking the server: the question does not fit in a URL. -->
		<div class="preview" role="status">
			<p>That is {pasted} addresses. Send it in batches of 100 or fewer.</p>
		</div>
		{@render commit(0, OVER_LIMIT)}
	{:else if askable}
		<!--
			An `{#await}` and not a `$derived(await …)`: nothing refreshes this query, and the
			audience is its argument — a new key, so a new promise. The rule it is not breaking is
			the one about queries a form or command refreshes, which is the sent list on the page.
		-->
		{#await previewAnnouncementAudience(audience)}
			<p class="preview" role="status">Counting who this reaches…</p>
			{@render commit(null, null)}
		{:then preview}
			{@const total = preview.recipients + preview.unmatched.length + preview.suspended.length}
			<div class="preview" role="status">
				{#if scope !== 'emails'}
					{#if preview.recipients === 0}
						<p>No account matches this audience.</p>
					{:else}
						<p>
							{preview.recipients}
							{plural(preview.recipients, 'account', 'accounts')} match this audience right now.
						</p>
					{/if}
				{:else if preview.overLimit}
					<p>That is more than 100 addresses. Send it in smaller batches.</p>
				{:else}
					<p>
						{preview.recipients} of {total}
						{plural(total, 'address', 'addresses')} match an account.
					</p>
				{/if}

				{#if preview.unmatched.length > 0}
					<p>No account for {preview.unmatched.join(', ')}.</p>
				{/if}
				{#if preview.suspended.length > 0}
					<p>Suspended, so skipped: {preview.suspended.join(', ')}.</p>
				{/if}
				{#if preview.invalid.length > 0}
					<p>Not an email address: {preview.invalid.join(', ')}.</p>
				{/if}
			</div>

			{@const blocked = preview.overLimit ? OVER_LIMIT : null}
			{@render commit(preview.recipients, blocked)}
		{:catch}
			<p class="issue" role="alert">
				The audience could not be counted. Reload the page and try again — nothing was sent.
			</p>
			{@render commit(null, null)}
		{/await}
	{:else}
		<p class="preview" role="status">Paste an address to see who this reaches.</p>
		{@render commit(null, null)}
	{/if}

	{#if sendAnnouncement.result}
		{@const result = sendAnnouncement.result}
		{#if result.ok}
			<div class="done" role="status">
				<p>
					Sent “{result.title}” to {result.recipients}
					{plural(result.recipients, 'account', 'accounts')}.
				</p>
				{#if result.unmatched.length > 0}
					<p>No account for {result.unmatched.join(', ')}.</p>
				{/if}
				{#if result.suspended.length > 0}
					<p>Skipped {result.suspended.join(', ')} — suspended.</p>
				{/if}
			</div>
		{:else}
			<p class="issue" role="alert">{result.problem}</p>
		{/if}
	{/if}
</form>

<style>
	h2 {
		margin-bottom: var(--space-3);
		font-size: var(--text-md);
	}

	form {
		max-width: 34rem;
		margin-bottom: var(--space-7);
	}

	.field {
		margin-bottom: var(--space-4);
	}

	label {
		display: block;
		margin-bottom: var(--space-2);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	.text-input,
	textarea {
		width: 100%;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: var(--text-base);
	}

	.text-input {
		height: 2.375rem;
		padding-block: 0;
	}

	textarea {
		resize: vertical;
	}

	fieldset {
		border: 0;
		padding: 0;
		margin: 0 0 var(--space-4);
	}

	legend {
		padding: 0;
		margin-bottom: var(--space-2);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	.option {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: baseline;
		gap: var(--space-1) var(--space-3);
		padding: var(--space-2) 0;
		margin: 0;
		border-top: 1px solid var(--line);
		text-transform: none;
		letter-spacing: normal;
		cursor: pointer;
	}

	.option input {
		grid-row: span 2;
		align-self: center;
	}

	.option-name {
		font-size: var(--text-base);
		color: var(--text);
	}

	.option-hint {
		grid-column: 2;
		font-size: var(--text-sm);
		color: var(--muted);
	}

	.hint,
	.warning,
	.preview {
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.hint {
		margin-top: var(--space-2);
	}

	/* The count sits in its own box so a changing figure is not lost inside running prose. */
	.preview {
		margin-bottom: var(--space-4);
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: var(--surface);
	}

	.preview p {
		margin: 0;
		max-width: none;
	}

	.preview p + p {
		margin-top: var(--space-2);
	}

	.warning {
		margin-bottom: var(--space-4);
		max-width: var(--measure);
	}

	.issue {
		margin-bottom: var(--space-3);
		color: var(--danger);
		font-size: var(--text-sm);
	}

	.done {
		margin-top: var(--space-4);
		color: var(--success);
		font-size: var(--text-sm);
	}

	.done p {
		margin: 0;
	}

	.done p + p {
		margin-top: var(--space-2);
	}
</style>
