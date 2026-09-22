<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { packs, formatUsd } from '@teggrouter/shared';
	import { initiatePurchase } from '#lib/remote/checkout.remote';

	let { data } = $props();

	// Kit 3 requires every field to come from `form.fields`: a plain `name=` attribute is
	// rejected at submit time with "contained a field that wasn't created with
	// form.fields.as(...)". The field also carries the current value, so no separate state.
	const field = $derived(initiatePurchase.fields.packId);

	const perDollar = (credits: number, cents: number) => Math.round(credits / (cents / 100));
</script>

<svelte:head><title>Buy credits — teggrouter</title></svelte:head>

<h1>Buy credits</h1>

{#if data.driver === 'local'}
	<p class="sandbox" role="status">
		No payment processor is configured on this deployment. Choosing a pack credits the account
		immediately without charging anything — useful for testing, and not something to leave on in
		production.
	</p>
{/if}

<form {...initiatePurchase}>
	<fieldset>
		<legend>Choose a pack</legend>

		{#each packs as pack (pack.id)}
			<label class:selected={(field.value() ?? 'starter') === pack.id}>
				<!-- Spread first, then the default: nothing preselected means the first submit
				     fails validation for a choice the page never asked the user to make. -->
				<input {...field.as('radio', pack.id)} checked={(field.value() ?? 'starter') === pack.id} />
				<span class="price">{formatUsd(pack.amountCents)}</span>
				<span class="credits">{pack.credits.toLocaleString('en-US')} credits</span>
				<span class="rate">{perDollar(pack.credits, pack.amountCents)} per dollar</span>
			</label>
		{/each}
	</fieldset>

	{#each initiatePurchase.fields.allIssues() ?? [] as issue (issue.message)}
		<p class="issue" role="alert">{issue.message}</p>
	{/each}

	<!--
		Stated immediately above the control that commits it, not in the footer. This is the
		last thing read before the decision becomes irreversible.
	-->
	<p class="warning">
		<strong>This cannot be undone.</strong> Credits are non-refundable for any reason, and are
		forfeited if you later close your account.
		<a href="/refund-policy">Refund policy</a>
	</p>

	<Button variant="primary" type="submit">
		{data.driver === 'local' ? 'Add credits without paying' : 'Continue to payment'}
	</Button>
</form>

<style>
	h1 {
		margin-bottom: var(--space-5);
	}

	.sandbox {
		max-width: var(--measure);
		margin-bottom: var(--space-5);
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in oklch, var(--warning) 40%, var(--line));
		border-radius: var(--radius-md);
		color: var(--warning);
		font-size: var(--text-sm);
	}

	fieldset {
		border: 0;
		padding: 0;
		margin: 0 0 var(--space-5);
		max-width: 44rem;
	}

	legend {
		padding: 0;
		margin-bottom: var(--space-3);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	label {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: baseline;
		gap: var(--space-3);
		padding: var(--space-4) 0;
		border-top: 1px solid var(--line);
		cursor: pointer;
	}

	label.selected .price {
		color: var(--accent);
	}

	input {
		grid-row: span 2;
		align-self: center;
	}

	.price {
		font-size: var(--text-lg);
		font-weight: 600;
	}

	.credits {
		font-family: var(--font-mono);
		font-size: var(--text-sm);
	}

	.rate {
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.issue {
		max-width: var(--measure);
		margin-bottom: var(--space-3);
		color: var(--danger);
		font-size: var(--text-sm);
	}

	.warning {
		max-width: var(--measure);
		margin-bottom: var(--space-5);
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
