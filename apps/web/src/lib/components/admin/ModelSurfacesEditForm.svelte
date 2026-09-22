<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import {
		API_SURFACES,
		API_SURFACE_LABELS,
		FAMILY_LABELS,
		MODEL_FAMILIES,
		type ApiSurface,
		type ModelFamily
	} from '@teggrouter/shared';
	import { saveModelSurfaces } from '#lib/remote/admin-models.remote';

	type Props = { slug: string; family: string; apiSurfaces: string[] };

	let { slug, family, apiSurfaces }: Props = $props();

	/*
	 * An instance per model, same reasoning as `PricingNoteEditForm`: the form function is a
	 * module singleton, so without `.for(slug)` an unsaved change follows you to the next
	 * model's page.
	 */
	const save = $derived(saveModelSurfaces.for(slug));
</script>

<form {...save}>
	<input {...save.fields.slug.as('hidden', slug)} />

	<fieldset>
		<legend>Family</legend>
		<p class="hint" id="family-help">
			Which of the five teggrouter sells. Code branches on this value, so it is a fixed choice, not
			free text — get it wrong and the model is grouped with the wrong provider everywhere the
			catalogue filters by family.
		</p>
		{#each MODEL_FAMILIES as candidate (candidate)}
			<label class="option">
				<!--
					`.as('radio', candidate)` sets this option's own value — it cannot know which
					option is already selected, since each call only ever sees one candidate. The
					explicit `checked` is the pre-fill for existing data; it is an initial DOM
					property, not a two-way binding, which is exactly what an uncontrolled radio
					wants here.
				-->
				<input
					{...save.fields.family.as('radio', candidate)}
					checked={candidate === family}
					aria-describedby="family-help"
				/>
				{FAMILY_LABELS[candidate as ModelFamily]}
			</label>
		{/each}
	</fieldset>

	<fieldset>
		<legend>API surfaces</legend>
		<p class="hint" id="surfaces-help">
			Which of the three proxy endpoints answer for this model. Defaults to all three — LiteLLM
			translates between them — so uncheck one only when the upstream itself refuses it.
		</p>
		{#each API_SURFACES as candidate (candidate)}
			<label class="option">
				<input
					{...save.fields.apiSurfaces.as('checkbox', candidate)}
					checked={apiSurfaces.includes(candidate)}
					aria-describedby="surfaces-help"
				/>
				{API_SURFACE_LABELS[candidate as ApiSurface]}
			</label>
		{/each}
	</fieldset>

	<p class="consequence">
		Saving changes what the model's Integration tab lists as reachable, and what the family filter
		on <code>/models</code> groups it under, immediately.
	</p>

	<Button variant="primary" type="submit" loading={Boolean(save.pending)}>Save</Button>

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

	fieldset {
		margin: 0 0 var(--space-4);
		padding: 0;
		border: none;
	}

	legend {
		padding: 0;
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

	.option {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-1) 0;
		font-size: var(--text-sm);
	}

	code {
		font-family: var(--font-mono);
		font-size: 0.875em;
	}

	.consequence {
		margin: var(--space-3) 0 var(--space-4);
		font-size: var(--text-sm);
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
