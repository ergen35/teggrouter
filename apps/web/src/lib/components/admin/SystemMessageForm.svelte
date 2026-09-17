<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import {
		createSystemMessage,
		type SystemMessageKind
	} from '#lib/remote/admin-announcements.remote';

	type Props = {
		/** The title of the banner live right now, or null. Only the title: the sentence below
		 *  needs a name and nothing else. */
		liveBanner: string | null;
		livePopup: string | null;
	};

	let { liveBanner, livePopup }: Props = $props();

	const kindField = $derived(createSystemMessage.fields.kind);
	const variantField = $derived(createSystemMessage.fields.variant);
	const titleField = $derived(createSystemMessage.fields.title);
	const bodyField = $derived(createSystemMessage.fields.body);
	const activateField = $derived(createSystemMessage.fields.activate);
	const startsField = $derived(createSystemMessage.fields.startsAt);
	const endsField = $derived(createSystemMessage.fields.endsAt);

	const KINDS = [
		{ id: 'banner', label: 'Banner', hint: 'A strip across the top of every page.' },
		{ id: 'popup', label: 'Popup', hint: 'A dialog over the page.' }
	] as const;

	const TONES = [
		{ id: 'info', label: 'Info', hint: 'Neutral news.' },
		{ id: 'warning', label: 'Warning', hint: 'Something is degraded.' },
		{ id: 'critical', label: 'Critical', hint: 'Something is down.' }
	] as const;

	const ACTIVATION = [
		{ id: 'off', label: 'Save it turned off' },
		{ id: 'now', label: 'Turn it on now' }
	] as const;

	const kind = $derived((kindField.value() ?? 'banner') as SystemMessageKind);
	const variant = $derived(variantField.value() ?? 'info');
	const activate = $derived(activateField.value() ?? 'off');

	const displaced = $derived(kind === 'banner' ? liveBanner : livePopup);

	const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

	/**
	 * These two fields are the one instant in the app a person types rather than one the app
	 * recorded, which is why they cannot go through `formatDateTime`: that renders in the
	 * viewer's zone and labels it nowhere. An admin in UTC+2 who types 14:00 into a box marked
	 * UTC would read the sentence below as 16:00, with no way to tell which of the two is wrong.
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

	/**
	 * The same UTC reading the server applies to these two fields. Duplicated rather than
	 * imported — a `.remote.ts` module exports remote functions and nothing else — and it has to
	 * match, or the sentence above the button describes a different message than the one saved.
	 */
	function utcInstant(value: string | undefined): Date | null {
		if (!value || !LOCAL_DATETIME.test(value)) return null;
		return new Date(`${value.length === 16 ? `${value}:00` : value}Z`);
	}

	const startsAt = $derived(utcInstant(startsField.value()));
	const endsAt = $derived(utcInstant(endsField.value()));

	/** Turned on and inside its window today — the condition the server gates the swap on. */
	const livesNow = $derived(
		activate === 'now' &&
			(!startsAt || startsAt.getTime() <= Date.now()) &&
			(!endsAt || endsAt.getTime() > Date.now())
	);
</script>

<h2>New message</h2>

<form {...createSystemMessage}>
	<fieldset>
		<legend>Where it shows</legend>
		{#each KINDS as option (option.id)}
			<label class="option">
				<!--
					Spread first, then the default. Nothing preselected means the first submit fails
					validation on a choice the form never asked anyone to make.
				-->
				<input {...kindField.as('radio', option.id)} checked={kind === option.id} />
				<span class="option-name">{option.label}</span>
				<span class="option-hint">{option.hint}</span>
			</label>
		{/each}
	</fieldset>

	<fieldset>
		<legend>Tone</legend>
		{#each TONES as option (option.id)}
			<label class="option">
				<input {...variantField.as('radio', option.id)} checked={variant === option.id} />
				<span class="option-name">{option.label}</span>
				<span class="option-hint">{option.hint}</span>
			</label>
		{/each}
	</fieldset>

	<div class="field">
		<label for="sys-title">Title</label>
		<input
			{...titleField.as('text')}
			id="sys-title"
			class="text-input"
			maxlength="120"
			autocomplete="off"
		/>
	</div>

	<div class="field">
		<label for="sys-body">Message (optional)</label>
		<textarea {...bodyField.as('text')} id="sys-body" rows="3" maxlength="500"></textarea>
	</div>

	<fieldset>
		<legend>Window (optional)</legend>
		<div class="window">
			<div>
				<label for="sys-starts">Starts (UTC)</label>
				<!-- Registered through `as('text')`; `type` only picks the browser control, so what
				     reaches the schema is the `YYYY-MM-DDTHH:mm` string it expects. -->
				<input
					{...startsField.as('text')}
					type="datetime-local"
					id="sys-starts"
					class="text-input"
				/>
			</div>
			<div>
				<label for="sys-ends">Ends (UTC)</label>
				<input {...endsField.as('text')} type="datetime-local" id="sys-ends" class="text-input" />
			</div>
		</div>
		<p class="hint">
			Leave both empty and it runs from the moment you turn it on until you turn it off. Times are
			read as UTC, not as your local time.
		</p>
	</fieldset>

	<fieldset>
		<legend>When you save</legend>
		{#each ACTIVATION as option (option.id)}
			<label class="option plain">
				<input {...activateField.as('radio', option.id)} checked={activate === option.id} />
				<span class="option-name">{option.label}</span>
			</label>
		{/each}
	</fieldset>

	{#each createSystemMessage.fields.allIssues() ?? [] as issue (issue.message)}
		<p class="issue" role="alert">{issue.message}</p>
	{/each}

	<!-- The consequence sits immediately above the control that commits it, and names the message
	     it would replace rather than describing one. -->
	{#if activate === 'off'}
		<p class="warning">
			Saved turned off, it is shown to nobody until you turn it on from the list below.
		</p>
	{:else if startsAt && startsAt.getTime() > Date.now()}
		<p class="warning">
			Saved turned on, it starts showing on {formatUtc(startsAt)}. Nothing changes today, and
			nothing else is turned off automatically when it starts.
		</p>
	{:else if !livesNow}
		<p class="warning">
			The window given has already closed, so turning it on now shows it to nobody.
		</p>
	{:else if displaced}
		<p class="warning">
			Turning it on shows it to every visitor, signed in or not, and turns off the {kind} that is live
			now, “{displaced}”.
		</p>
	{:else}
		<!--
			A banner really does reach every page; a popup does not — the root layout holds it back on
			the sign-in pages, the admin area and anywhere a critical banner is already showing.
		-->
		<p class="warning">
			{kind === 'banner'
				? 'Turning it on shows it to every visitor, signed in or not.'
				: 'Turning it on opens it once for every visitor on the public site and the signed-in app. It never opens over the sign-in pages or the admin area.'}
		</p>
	{/if}

	<Button variant="primary" type="submit" loading={Boolean(createSystemMessage.pending)}>
		Save message
	</Button>

	{#if createSystemMessage.result}
		{@const result = createSystemMessage.result}
		<p class="done" role="status">
			{#if result.active && result.turnedOff}
				Saved. “{result.title}” is on, and “{result.turnedOff}” was turned off.
			{:else if result.active}
				Saved. “{result.title}” is on.
			{:else}
				Saved. “{result.title}” is off until you turn it on.
			{/if}
		</p>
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

	/* Two words and no hint, so the second row would only add empty space. */
	.plain {
		grid-template-rows: auto;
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

	/* Two times side by side until the column is too narrow to hold them. */
	.window {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: var(--space-3);
	}

	.hint,
	.warning {
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.hint {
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
</style>
