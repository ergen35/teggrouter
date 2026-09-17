<script lang="ts">
	type Props = { pricingNote: string | null; docUrl: string | null };

	let { pricingNote, docUrl }: Props = $props();
</script>

{#if pricingNote}
	<p>{pricingNote}</p>
{:else}
	<p class="empty">Pricing for this model has not been published yet.</p>
{/if}

<p class="basis">
	You are charged what the upstream provider reports for the request, converted to credits.
	teggrouter computes nothing of its own — there is no per-token formula on our side to get wrong.
</p>

{#if docUrl}
	<p><a href={docUrl} rel="noreferrer">Provider documentation</a></p>
{/if}

<style>
	p {
		color: var(--muted);
	}

	.basis {
		font-size: var(--text-sm);
		border-top: 1px solid var(--line);
		padding-top: var(--space-3);
	}

	.empty {
		font-style: italic;
	}
</style>
