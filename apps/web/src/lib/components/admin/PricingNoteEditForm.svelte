<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { savePricingNote } from '#lib/remote/admin-models.remote';

	type Props = { slug: string; pricingNote: string | null };

	let { slug, pricingNote }: Props = $props();

	/*
	 * An instance per model. The form function is a module singleton, so without `.for(slug)` an
	 * unsaved note — and the "Saved." line — follow you to the next model's page, where the next
	 * save would write the first model's note onto the second.
	 */
	const save = $derived(savePricingNote.for(slug));
</script>

<form {...save}>
	<input {...save.fields.slug.as('hidden', slug)} />

	<label for="pricing-note">Pricing note</label>

	<!--
		Both claims here are true today and worth keeping true: `listModels` selects
		`pricing_note` and the public table renders it, and `ModelPricingTab` renders it with
		"Pricing for this model has not been published yet." when it is null.
	-->
	<p class="hint" id="pricing-note-help">
		Every model bills on the same tier grid, published on <code>/pricing</code> — this note is not a rate,
		it is context: what this model tends to cost in practice, a quirk worth flagging, or nothing at all
		if the grid already says everything that matters. It shows in the models table and on the model's
		Pricing tab.
	</p>

	<textarea
		{...save.fields.pricingNote.as('text', pricingNote ?? '')}
		id="pricing-note"
		aria-describedby="pricing-note-help"
		rows="3"
		maxlength="240"></textarea>

	<p class="consequence">
		Saving replaces the note on <code>/models</code> and on this model's page immediately. Leaving the
		box empty removes it, and the model then shows no price at all.
	</p>

	<Button variant="primary" type="submit" loading={Boolean(save.pending)}>Save pricing note</Button>

	{#each save.fields.allIssues() ?? [] as issue (issue.message)}
		<p class="issue" role="alert">{issue.message}</p>
	{/each}

	{#if save.result?.ok}
		<p class="saved" role="status">Saved.</p>
	{/if}
</form>

<style>
	form {
		max-width: 34rem;
	}

	label {
		display: block;
		margin-bottom: var(--space-2);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	.hint {
		margin-bottom: var(--space-3);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	textarea {
		width: 100%;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: var(--text-base);
		resize: vertical;
	}

	.consequence {
		margin: var(--space-3) 0 var(--space-4);
		font-size: var(--text-sm);
	}

	code {
		font-family: var(--font-mono);
		font-size: 0.875em;
	}

	.issue {
		margin-top: var(--space-3);
		color: var(--danger);
		font-size: var(--text-sm);
	}

	.saved {
		margin-top: var(--space-3);
		color: var(--success);
		font-size: var(--text-sm);
	}
</style>
