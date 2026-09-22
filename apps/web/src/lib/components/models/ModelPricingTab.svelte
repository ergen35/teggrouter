<script lang="ts">
	import Table from '#lib/components/ui/Table.svelte';
	import { dec, type SaleTier } from '@teggrouter/shared';

	type Props = { pricingNote: string | null; docUrl: string | null; saleTiers: SaleTier[] };

	let { pricingNote, docUrl, saleTiers }: Props = $props();

	const number = (n: number) => n.toLocaleString('en-US');

	/** "Up to 10,000", "10,001 – 100,000", "Over 100,000" — the label a tier row is read by. */
	function range(tier: SaleTier, previousUpTo: number | null): string {
		if (tier.upTo === null) return `Over ${number(previousUpTo ?? 0)} tokens`;
		if (previousUpTo === null) return `Up to ${number(tier.upTo)} tokens`;
		return `${number(previousUpTo + 1)} – ${number(tier.upTo)} tokens`;
	}
</script>

{#if pricingNote}
	<p>{pricingNote}</p>
{:else}
	<p class="basis">
		Bills on the same tier grid as every other model: a fixed credit price for the request's total
		tokens (input plus output), not a rate per token.
	</p>
{/if}

<Table caption="Credit price by tier" hideCaption>
	<thead>
		<tr>
			<th>Total tokens</th>
			<th data-numeric>Price</th>
		</tr>
	</thead>
	<tbody>
		{#each saleTiers as tier, i (tier.upTo ?? 'open')}
			<tr>
				<td>{range(tier, saleTiers[i - 1]?.upTo ?? null)}</td>
				<td data-numeric>{dec(tier.credits)} credit{dec(tier.credits) === '1' ? '' : 's'}</td>
			</tr>
		{/each}
	</tbody>
</Table>

{#if docUrl}
	<p><a href={docUrl} rel="noreferrer">Provider documentation</a></p>
{/if}

<style>
	p {
		color: var(--muted);
	}

	.basis {
		font-size: var(--text-sm);
	}

	:global(table) {
		margin-top: var(--space-4);
	}
</style>
