<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { formatCreditDelta, formatCredits } from '#lib/utils/credits';
	import { addCreditAdjustment } from '#lib/remote/admin-users.remote';

	type Props = {
		userId: string;
		email: string;
		/** The balance as it stands, so the sentence above the button names a real figure. */
		balance: string;
	};

	let { userId, email, balance }: Props = $props();

	const amountField = $derived(addCreditAdjustment.fields.amount);
	const labelField = $derived(addCreditAdjustment.fields.label);
	const reasonField = $derived(addCreditAdjustment.fields.reason);

	const LABELS = [
		{ id: 'gift', label: 'Gift', hint: 'Credits given, with nothing owed.' },
		{ id: 'bonus', label: 'Bonus', hint: 'Extra on top of something bought.' },
		{
			id: 'reconciliation',
			label: 'Reconciliation',
			hint: 'Putting the balance back in line with what happened.'
		},
		{ id: 'correction', label: 'Correction', hint: 'Undoing a mistake made here.' }
	];

	/** Read off the field itself, so the warning tracks what is actually in the box. */
	const removing = $derived((amountField.value() ?? '').trim().startsWith('-'));
</script>

<form {...addCreditAdjustment}>
	<input {...addCreditAdjustment.fields.userId.as('hidden', userId)} />

	<div class="field">
		<label for="adjust-amount">Amount</label>
		<input
			{...amountField.as('text')}
			id="adjust-amount"
			class="text-input"
			inputmode="decimal"
			autocomplete="off"
			placeholder="250"
		/>
		<p class="hint">
			A positive number adds credits, a negative one takes them away. Up to six decimals.
		</p>
	</div>

	<fieldset>
		<legend>Label</legend>
		{#each LABELS as option (option.id)}
			<label class="option">
				<!--
					Spread first, then the default. Nothing preselected means the first submit fails
					validation on a choice the form never asked anyone to make.
				-->
				<input
					{...labelField.as('radio', option.id)}
					checked={(labelField.value() ?? 'gift') === option.id}
				/>
				<span class="option-name">{option.label}</span>
				<span class="option-hint">{option.hint}</span>
			</label>
		{/each}
	</fieldset>

	<div class="field">
		<label for="adjust-reason">Reason</label>
		<textarea {...reasonField.as('text')} id="adjust-reason" rows="3" maxlength="500"></textarea>
		<p class="hint">
			The user reads this in their own credit history and in the notification they get. Write it for
			them.
		</p>
	</div>

	{#each addCreditAdjustment.fields.allIssues() ?? [] as issue (issue.message)}
		<p class="issue" role="alert">{issue.message}</p>
	{/each}

	{#if addCreditAdjustment.result && !addCreditAdjustment.result.ok}
		<p class="issue" role="alert">{addCreditAdjustment.result.message}</p>
	{/if}

	<!--
		The consequence sits immediately above the control that commits it, with the figure the
		account actually holds. No projected balance: the result of the arithmetic comes back from
		the server after the write, and a preview that disagrees with it is worse than none.
	-->
	<p class="warning">
		This is written to the account immediately and appears in the user's own credit history with the
		reason above. They are notified in the app. {email} has
		<strong>{formatCredits(balance)} credits</strong> right now.
	</p>

	{#if removing}
		<p class="warning">
			A negative amount removes credits. It cannot take the balance below zero — if it would,
			nothing is written and this form says so.
		</p>
	{/if}

	<Button variant="primary" type="submit" loading={Boolean(addCreditAdjustment.pending)}>
		Write the adjustment
	</Button>

	{#if addCreditAdjustment.result?.ok}
		<p class="done" role="status">
			{formatCreditDelta(addCreditAdjustment.result.amount)} credits written as a
			{addCreditAdjustment.result.label}. {email} now has
			{formatCredits(addCreditAdjustment.result.balance)} credits.
		</p>
	{/if}
</form>

<style>
	form {
		max-width: 34rem;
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
	.warning {
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.hint {
		margin-top: var(--space-2);
	}

	.warning {
		margin-bottom: var(--space-4);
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
