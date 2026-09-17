<script lang="ts">
	const questions = [
		{
			q: 'Are my prompts used to train models?',
			a: 'No. Not by us, and we do not sell or share them for that purpose. They are stored for 90 days so a reported abuse or a support case can be investigated, then deleted automatically.'
		},
		{
			q: 'How is a request priced?',
			a: 'We charge what the upstream provider reports for that request, converted to credits. There is no formula on our side — no per-token maths of our own to get wrong, and no surcharge applied after the fact.'
		},
		{
			q: 'Do credits expire?',
			a: 'No, not while your account is open. If you close your account, any remaining balance is forfeited.'
		},
		{
			q: 'Can I get a refund?',
			a: 'No, in any circumstance. That is why the smallest pack exists — start there.'
		},
		{
			q: 'What happens when a model goes down?',
			a: 'Your request fails and you are not charged for it. We do not silently route you to a different model: you asked for one, and getting another one back without being told would be worse than an error.'
		},
		{
			q: 'Is there a free tier?',
			a: 'No. There is no trial credit and no free quota. The smallest pack is the smallest commitment.'
		},
		{
			q: 'Which tools does this work with?',
			a: 'Anything that speaks the OpenAI API and lets you change the base URL — Cursor, Codex, Zed, Continue, Cline and others. We publish setup guides for the first three.'
		},
		{
			q: 'Can I use this in production?',
			a: 'You can, but read the terms first: there is no uptime guarantee and a single upstream provider with no fallback. Plenty of people will find that fine for their own work and not fine for a customer-facing product.'
		}
	];
</script>

<svelte:head>
	<title>FAQ — teggrouter</title>
	<meta
		name="description"
		content="Straight answers about pricing, privacy, refunds and availability."
	/>
</svelte:head>

<div class="page">
	<h1>Questions</h1>

	<dl>
		{#each questions as item (item.q)}
			<div>
				<dt>{item.q}</dt>
				<dd>{item.a}</dd>
			</div>
		{/each}
	</dl>
</div>

<style>
	.page {
		max-width: var(--page-max);
		margin: 0 auto;
		padding: var(--space-7) var(--space-4) var(--space-8);
	}

	dl {
		margin: var(--space-6) 0 0;
		max-width: var(--measure);
	}

	/* Questions open by default: an accordion here would hide eight short answers behind
	   eight clicks, and none of them is long enough to be worth folding away. */
	div {
		border-top: 1px solid var(--line);
		padding: var(--space-5) 0;
	}

	dt {
		font-weight: 600;
		margin-bottom: var(--space-2);
	}

	dd {
		margin: 0;
		color: var(--muted);
	}
</style>
