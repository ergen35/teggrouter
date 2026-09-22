<script lang="ts">
	import { formatCredits } from '#lib/utils/credits';
	import type { UsageSummary } from '#lib/remote/usage.remote';

	type Props = { summary: UsageSummary };

	let { summary }: Props = $props();

	const number = (n: number) => n.toLocaleString('en-US');
</script>

<dl>
	<div>
		<dt>Requests</dt>
		<dd>{number(summary.requests)}</dd>
	</div>
	<div>
		<dt>Credits spent</dt>
		<dd>{formatCredits(summary.credits)}</dd>
	</div>
	<div>
		<dt>Tokens</dt>
		<dd>{number(summary.tokens)}</dd>
	</div>
	<div>
		<dt>Models used</dt>
		<dd>{number(summary.models)}</dd>
	</div>
</dl>

{#if summary.errors > 0 || summary.unbilled > 0}
	<ul class="notes">
		{#if summary.errors > 0}
			<li>
				{number(summary.errors)} request{summary.errors === 1 ? '' : 's'} failed or timed out. A failed
				request still appears below, and carries no cost — nothing was billed for it.
			</li>
		{/if}
		{#if summary.unbilled > 0}
			<!--
				Stated rather than hidden: `cost_credits` is null when a request failed, or when its
				tier could not be resolved and was left for review rather than guessed (§8.1bis). A
				user comparing their balance against this page needs to know why the two differ.
			-->
			<li>
				{number(summary.unbilled)} request{summary.unbilled === 1 ? '' : 's'} carried no cost and
				{summary.unbilled === 1 ? 'was' : 'were'} not charged — each either failed, or its tier could
				not be resolved.
			</li>
		{/if}
	</ul>
{/if}

<style>
	dl {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
		gap: var(--space-5);
		margin: 0 0 var(--space-5);
	}

	dt {
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
		margin-bottom: var(--space-1);
	}

	dd {
		margin: 0;
		font-size: var(--text-xl);
		font-variant-numeric: tabular-nums;
		line-height: 1.1;
	}

	.notes {
		list-style: none;
		margin: 0 0 var(--space-6);
		padding: 0;
		max-width: var(--measure);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.notes li + li {
		margin-top: var(--space-2);
	}
</style>
