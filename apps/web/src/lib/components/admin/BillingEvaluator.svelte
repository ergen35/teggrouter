<script lang="ts">
	import Badge from '#lib/components/ui/Badge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Table from '#lib/components/ui/Table.svelte';
	import {
		DEFAULT_TARGET_MARGIN,
		dec,
		evaluate,
		recommendSaleTiers,
		type CostTier,
		type Evaluation,
		type SaleTier
	} from '@teggrouter/shared';
	import { applyBillingPolicy, type BillingPolicyState } from '#lib/remote/admin-billing.remote';

	type Props = {
		current: BillingPolicyState['current'];
		history: BillingPolicyState['history'];
		packs: BillingPolicyState['packs'];
		creditsInCirculation: string;
		evaluation: Evaluation;
	};

	let { current, history, packs, creditsInCirculation, evaluation: inForce }: Props = $props();

	type CostRow = { key: number; upTo: string; cauris: string };
	type SaleRow = { key: number; upTo: string; credits: string };

	let nextKey = 0;

	// Seeded once from the grid in force. A refresh after applying lands here again with the
	// new current grid, which is exactly what should happen — the draft becomes the new baseline.
	// svelte-ignore state_referenced_locally
	let costRows = $state<CostRow[]>(
		current.costTiers.map((t) => ({
			key: nextKey++,
			upTo: t.upTo === null ? '' : String(t.upTo),
			cauris: t.cauris
		}))
	);
	// svelte-ignore state_referenced_locally
	let saleRows = $state<SaleRow[]>(
		current.saleTiers.map((t) => ({
			key: nextKey++,
			upTo: t.upTo === null ? '' : String(t.upTo),
			credits: t.credits
		}))
	);

	let targetMargin = $state(DEFAULT_TARGET_MARGIN);

	const fields = $derived(applyBillingPolicy.fields);

	/** `''` reads as open-ended; anything else is asked of `Number()` and left for validation to
	 *  catch if it isn't a whole number. */
	function parseUpTo(raw: string): number | null {
		const value = raw.trim();
		return value === '' ? null : Number(value);
	}

	const caurisPerUsdLive = $derived(fields.caurisPerUsd.value() ?? current.caurisPerUsd);

	const costTiersLive = $derived<CostTier[]>(
		costRows.map((row, i) => ({
			upTo: parseUpTo(fields.costTiers[i]?.upTo.value() ?? row.upTo),
			cauris: fields.costTiers[i]?.cauris.value() ?? row.cauris
		}))
	);

	const saleTiersLive = $derived<SaleTier[]>(
		saleRows.map((row, i) => ({
			upTo: parseUpTo(fields.saleTiers[i]?.upTo.value() ?? row.upTo),
			credits: fields.saleTiers[i]?.credits.value() ?? row.credits
		}))
	);

	/*
	 * The same function the server calls, on the same shape, recomputed on every keystroke —
	 * `evaluate()` never throws, so a half-typed grid comes back `valid: false` with sentences
	 * instead of blanking this panel while an admin is still typing.
	 */
	const draft = $derived(
		evaluate(
			{ caurisPerUsd: caurisPerUsdLive, costTiers: costTiersLive, saleTiers: saleTiersLive },
			packs,
			{ creditsInCirculation }
		)
	);

	function saleTiersDiffer(before: SaleTier[], after: SaleTier[]): boolean {
		if (before.length !== after.length) return true;
		return before.some((tier, i) => {
			const next = after[i]!;
			if (tier.upTo !== next.upTo) return true;
			try {
				return dec(tier.credits) !== dec(next.credits);
			} catch {
				return true;
			}
		});
	}

	/** Drives the consequence paragraph above the confirm phrase — the notice this write owes
	 *  every balance it touches (§5's "no grandfathering" clause) only fires when this is true. */
	const willAnnounce = $derived(draft.valid && saleTiersDiffer(current.saleTiers, saleTiersLive));

	function addCostRow() {
		costRows = [...costRows, { key: nextKey++, upTo: '', cauris: '' }];
	}

	function removeCostRow(index: number) {
		const previousCount = costRows.length;
		const survivors = costRows
			.map((row, i) => ({
				upTo: fields.costTiers[i]?.upTo.value() ?? row.upTo,
				cauris: fields.costTiers[i]?.cauris.value() ?? row.cauris
			}))
			.filter((_, i) => i !== index);

		costRows = survivors.map((row) => ({ key: nextKey++, ...row }));
		survivors.forEach((row, i) => {
			fields.costTiers[i]!.upTo.set(row.upTo);
			fields.costTiers[i]!.cauris.set(row.cauris);
		});
		for (let i = survivors.length; i < previousCount; i += 1) {
			fields.costTiers[i]!.upTo.set('');
			fields.costTiers[i]!.cauris.set('');
		}
	}

	function addSaleRow() {
		saleRows = [...saleRows, { key: nextKey++, upTo: '', credits: '' }];
	}

	function removeSaleRow(index: number) {
		const previousCount = saleRows.length;
		const survivors = saleRows
			.map((row, i) => ({
				upTo: fields.saleTiers[i]?.upTo.value() ?? row.upTo,
				credits: fields.saleTiers[i]?.credits.value() ?? row.credits
			}))
			.filter((_, i) => i !== index);

		saleRows = survivors.map((row) => ({ key: nextKey++, ...row }));
		survivors.forEach((row, i) => {
			fields.saleTiers[i]!.upTo.set(row.upTo);
			fields.saleTiers[i]!.credits.set(row.credits);
		});
		for (let i = survivors.length; i < previousCount; i += 1) {
			fields.saleTiers[i]!.upTo.set('');
			fields.saleTiers[i]!.credits.set('');
		}
	}

	/** Fills the sale rows from `recommendSaleTiers`, one row per provider tier, priced to leave
	 *  `targetMargin` on the pack giving the most credits per dollar. Still editable afterwards. */
	function recommend() {
		const recommended = recommendSaleTiers(costTiersLive, caurisPerUsdLive, packs, targetMargin);
		if (recommended.length === 0) return;

		const previousCount = saleRows.length;
		saleRows = recommended.map((t) => ({
			key: nextKey++,
			upTo: t.upTo === null ? '' : String(t.upTo),
			credits: t.credits
		}));
		recommended.forEach((t, i) => {
			fields.saleTiers[i]!.upTo.set(t.upTo === null ? '' : String(t.upTo));
			fields.saleTiers[i]!.credits.set(t.credits);
		});
		for (let i = recommended.length; i < previousCount; i += 1) {
			fields.saleTiers[i]!.upTo.set('');
			fields.saleTiers[i]!.credits.set('');
		}
	}

	function marginTone(ratio: string): 'success' | 'warning' | 'danger' {
		const value = Number(ratio);
		if (value < 0) return 'danger';
		if (value < 0.2) return 'warning';
		return 'success';
	}

	const pct = (ratio: string) => `${(Number(ratio) * 100).toFixed(1)}%`;
	const tokens = (n: number | null) => (n === null ? '∞' : n.toLocaleString('en-US'));

	const UTC_DATE = new Intl.DateTimeFormat('en-GB', {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
		timeZone: 'UTC'
	});
</script>

{#snippet evaluationTable(evaluation: Evaluation)}
	{#if !evaluation.valid}
		<ul class="problems">
			{#each evaluation.problems as problem, i (i)}
				<li>{problem}</li>
			{/each}
		</ul>
	{:else}
		<Table caption="Tiers" hideCaption>
			<thead>
				<tr>
					<th>Tier</th>
					<th>Provider cost</th>
					<th>Sale price</th>
					<th>Cauris / credit</th>
					<th>Breakeven</th>
					{#each packs as pack (pack.id)}
						<th>{pack.id} margin</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each evaluation.tiers as tier (tier.index)}
					<tr>
						<td>{tokens(tier.from)} – {tokens(tier.upTo)}</td>
						<td>{tier.costCauris} cauris (${tier.costUsd})</td>
						<td>{tier.saleCredits} credits</td>
						<td>{tier.caurisPerCredit}</td>
						<td>{tier.breakevenCredits} credits</td>
						{#each tier.packs as pack (pack.packId)}
							<td><Badge tone={marginTone(pack.marginRatio)}>{pct(pack.marginRatio)}</Badge></td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</Table>

		<dl class="summary">
			{#if evaluation.thinnest}
				<div>
					<dt>Thinnest margin</dt>
					<dd>
						<Badge tone={marginTone(evaluation.thinnest.marginRatio)}
							>{pct(evaluation.thinnest.marginRatio)}</Badge
						>
						on {evaluation.thinnest.packId}, tier {evaluation.thinnest.tierIndex + 1}
					</dd>
				</div>
			{/if}
			<div>
				<dt>Worst cauris / credit</dt>
				<dd>{evaluation.worstCaurisPerCredit}</dd>
			</div>
			{#if evaluation.circulation}
				<div>
					<dt>Reserve for credits in circulation</dt>
					<dd>
						{evaluation.circulation.reserveCauris} cauris (${evaluation.circulation.reserveUsd})
					</dd>
				</div>
			{/if}
		</dl>

		<Table caption="Pack treasury" hideCaption>
			<thead>
				<tr>
					<th>Pack</th>
					<th>Price</th>
					<th>Credits</th>
					<th>Reserve</th>
					<th>Withdrawable</th>
				</tr>
			</thead>
			<tbody>
				{#each evaluation.packs as pack (pack.packId)}
					<tr>
						<td>{pack.packId}</td>
						<td>${pack.amountUsd}</td>
						<td>{pack.credits}</td>
						<td>{pack.reserveCauris} cauris (${pack.reserveUsd})</td>
						<td>${pack.withdrawableUsd} ({pct(pack.withdrawableRatio)})</td>
					</tr>
				{/each}
			</tbody>
		</Table>
	{/if}
{/snippet}

<section class="in-force">
	<h2>Grid in force</h2>
	<p class="hint">
		Applied on {UTC_DATE.format(current.createdAt)} UTC. “{current.note}”
	</p>
	{@render evaluationTable(inForce)}
</section>

{#if history.length > 0}
	<section class="history">
		<h2>History</h2>
		<Table caption="Previous grids" hideCaption>
			<thead>
				<tr>
					<th>Applied</th>
					<th>By</th>
					<th>Note</th>
				</tr>
			</thead>
			<tbody>
				{#each history as row (row.id)}
					<tr>
						<td>{UTC_DATE.format(row.createdAt)} UTC</td>
						<td>{row.createdByEmail ?? '—'}</td>
						<td>{row.note}</td>
					</tr>
				{/each}
			</tbody>
		</Table>
	</section>
{/if}

<section class="editor">
	<h2>Draft a new grid</h2>
	<p class="hint">
		Recomputed on every keystroke, with the same code the server re-checks on submit.
	</p>

	<form {...applyBillingPolicy}>
		<div class="field rate">
			<label for="cauris-per-usd">Cauris per dollar</label>
			<input
				{...fields.caurisPerUsd.as('text', current.caurisPerUsd)}
				id="cauris-per-usd"
				class="text-input"
				inputmode="decimal"
				autocomplete="off"
			/>
		</div>

		<fieldset>
			<legend>Provider cost tiers</legend>
			{#each costRows as row, index (row.key)}
				<div class="tier-row">
					<div class="field">
						<label for="cost-upto-{row.key}">Up to (tokens)</label>
						<input
							{...fields.costTiers[index]!.upTo.as('text', row.upTo)}
							id="cost-upto-{row.key}"
							class="text-input"
							placeholder="Open-ended"
							inputmode="numeric"
						/>
					</div>
					<div class="field">
						<label for="cost-cauris-{row.key}">Cauris</label>
						<input
							{...fields.costTiers[index]!.cauris.as('text', row.cauris)}
							id="cost-cauris-{row.key}"
							class="text-input"
							inputmode="decimal"
						/>
					</div>
					<Button size="sm" variant="ghost" type="button" onclick={() => removeCostRow(index)}>
						Remove<span class="visually-hidden"> cost tier {index + 1}</span>
					</Button>
				</div>
			{/each}
			<Button size="sm" variant="secondary" type="button" onclick={addCostRow}
				>Add a cost tier</Button
			>
		</fieldset>

		<fieldset>
			<legend>Sale tiers</legend>

			<div class="recommend">
				<label for="target-margin">Target margin</label>
				<input
					id="target-margin"
					class="text-input target-margin"
					inputmode="decimal"
					bind:value={targetMargin}
				/>
				<Button size="sm" variant="secondary" type="button" onclick={recommend}>
					Recommend sale grid
				</Button>
			</div>

			{#each saleRows as row, index (row.key)}
				<div class="tier-row">
					<div class="field">
						<label for="sale-upto-{row.key}">Up to (tokens)</label>
						<input
							{...fields.saleTiers[index]!.upTo.as('text', row.upTo)}
							id="sale-upto-{row.key}"
							class="text-input"
							placeholder="Open-ended"
							inputmode="numeric"
						/>
					</div>
					<div class="field">
						<label for="sale-credits-{row.key}">Credits</label>
						<input
							{...fields.saleTiers[index]!.credits.as('text', row.credits)}
							id="sale-credits-{row.key}"
							class="text-input"
							inputmode="decimal"
						/>
					</div>
					<Button size="sm" variant="ghost" type="button" onclick={() => removeSaleRow(index)}>
						Remove<span class="visually-hidden"> sale tier {index + 1}</span>
					</Button>
				</div>
			{/each}
			<Button size="sm" variant="secondary" type="button" onclick={addSaleRow}
				>Add a sale tier</Button
			>
		</fieldset>

		<h3>Preview</h3>
		{@render evaluationTable(draft)}

		<div class="field">
			<label for="billing-note">Note</label>
			<textarea {...fields.note.as('text')} id="billing-note" rows="2" maxlength="500"></textarea>
			<p class="hint">Why this grid replaces the last one. The next admin reads it.</p>
		</div>

		<p class="warning">
			Applying writes a new version of the pricing grid immediately. Every request from this point
			on is billed against it.
			{#if willAnnounce}
				The sale prices changed, so every account is notified — credits already held are repriced
				too, not only new purchases.
			{/if}
		</p>

		<div class="field">
			<label for="confirm-phrase">Type “reprice every balance” to confirm</label>
			<input
				{...fields.confirmPhrase.as('text')}
				id="confirm-phrase"
				class="text-input"
				autocomplete="off"
			/>
		</div>

		{#each fields.allIssues() ?? [] as issue, i (i)}
			<p class="issue" role="alert">{issue.message}</p>
		{/each}

		{#if applyBillingPolicy.result && !applyBillingPolicy.result.ok}
			{#each applyBillingPolicy.result.problems as problem, i (i)}
				<p class="issue" role="alert">{problem}</p>
			{/each}
		{/if}

		<Button variant="primary" type="submit" loading={Boolean(applyBillingPolicy.pending)}>
			Apply grid
		</Button>

		{#if applyBillingPolicy.result?.ok}
			<p class="done" role="status">
				Applied.
				{applyBillingPolicy.result.announced ? 'Every account has been notified.' : ''}
			</p>
		{/if}
	</form>
</section>

<style>
	h2 {
		margin-bottom: var(--space-2);
		font-size: var(--text-md);
	}

	h3 {
		margin: var(--space-5) 0 var(--space-3);
		font-size: var(--text-sm);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
	}

	.hint {
		max-width: var(--measure);
		margin-bottom: var(--space-3);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.in-force,
	.history {
		margin-bottom: var(--space-6);
	}

	.editor {
		max-width: 56rem;
	}

	.summary {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: var(--space-3);
		margin: var(--space-4) 0;
	}

	.summary dt {
		font-size: var(--text-xs);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
	}

	.summary dd {
		margin: 0;
		font-size: var(--text-base);
	}

	.problems {
		margin: 0;
		padding-left: var(--space-4);
		color: var(--danger);
		font-size: var(--text-sm);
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

	.tier-row {
		display: grid;
		grid-template-columns: 1fr 1fr auto;
		align-items: end;
		gap: var(--space-3);
		margin-bottom: var(--space-2);
		padding: var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
	}

	@media (max-width: 40rem) {
		.tier-row {
			grid-template-columns: 1fr;
		}
	}

	.recommend {
		display: flex;
		align-items: end;
		gap: var(--space-3);
		margin-bottom: var(--space-3);
	}

	.target-margin {
		width: 6rem;
	}

	.rate {
		max-width: 16rem;
	}

	.field {
		margin-bottom: var(--space-3);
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

	.warning {
		max-width: var(--measure);
		margin: var(--space-4) 0;
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in oklch, var(--danger) 40%, var(--line));
		border-radius: var(--radius-md);
		color: var(--danger);
		font-size: var(--text-sm);
	}

	.issue {
		margin-top: var(--space-2);
		color: var(--danger);
		font-size: var(--text-sm);
	}

	.done {
		margin-top: var(--space-3);
		color: var(--success);
		font-size: var(--text-sm);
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
