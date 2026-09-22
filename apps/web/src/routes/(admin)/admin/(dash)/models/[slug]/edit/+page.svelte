<script lang="ts">
	import { page } from '$app/state';
	import Badge from '#lib/components/ui/Badge.svelte';
	import ModelDocEditor from '#lib/components/admin/ModelDocEditor.svelte';
	import ModelSurfacesEditForm from '#lib/components/admin/ModelSurfacesEditForm.svelte';
	import PricingNoteEditForm from '#lib/components/admin/PricingNoteEditForm.svelte';
	import ReferenceDocsEditForm from '#lib/components/admin/ReferenceDocsEditForm.svelte';
	import { getModelEditor } from '#lib/remote/admin-models.remote';

	const slug = $derived(page.params.slug!);

	/*
	 * Awaited at the top level and deliberately not inside a `<svelte:boundary>`. A moderator can
	 * reach this URL — the `(dash)` layout admits both staff roles — so the 403 from
	 * `requireAdminActor()` is the only thing keeping them out, and a `pending` boundary catches
	 * it and serves a 200 with a skeleton instead of a denial. Same for the 404 on an unknown
	 * slug. There is no `+page.server.ts` either: remote functions run outside route guards, so
	 * the guard has to be where it is.
	 */
	const editor = $derived(await getModelEditor(slug));
</script>

<svelte:head><title>{editor.displayName} — teggrouter admin</title></svelte:head>

<p class="back"><a href="/admin/models">← All models</a></p>

<header>
	<h1>{editor.displayName}</h1>
	<p class="meta">
		<code>{editor.slug}</code> · {editor.provider} · served as
		<code>{editor.litellmModelName}</code>
		<Badge tone={editor.isActive ? 'success' : 'neutral'}>
			{editor.isActive ? 'Active' : 'Inactive'}
		</Badge>
	</p>
	<p class="lede">
		Everything on this page is published to <code>/models/{editor.slug}</code> the moment it is saved.
		There is no draft state.
	</p>
	{#if !editor.isActive}
		<p class="lede">
			This model is inactive, so that page returns 404 today. Nothing you write here is visible to
			anyone until it is activated.
		</p>
	{/if}
</header>

<!--
	Keyed on the slug because SvelteKit reuses this component when only the parameter changes.
	Both editors below hold state seeded from their first props — the preview HTML and the
	reference-link rows — and without a fresh instance per model they would carry the previous
	model's rows into this one's form.
-->
{#key editor.slug}
	<section>
		<h2>Description</h2>
		<ModelDocEditor slug={editor.slug} {...editor.doc} />
	</section>

	<section>
		<h2>Family &amp; API surfaces</h2>
		<ModelSurfacesEditForm
			slug={editor.slug}
			family={editor.family}
			apiSurfaces={editor.apiSurfaces}
		/>
	</section>

	<section>
		<h2>Pricing note</h2>
		<PricingNoteEditForm slug={editor.slug} pricingNote={editor.pricingNote} />
	</section>

	<section>
		<h2>Reference links</h2>
		<ReferenceDocsEditForm slug={editor.slug} {...editor.referenceDocs} />
	</section>
{/key}

<p class="closing">
	Name, provider, context length and the proxy model name are not editable here. They describe what
	the proxy serves, and changing one of them in this table alone would make the two catalogues
	disagree.
</p>

<style>
	.back {
		font-size: var(--text-sm);
		margin-bottom: var(--space-4);
	}

	header {
		margin-bottom: var(--space-6);
	}

	h1 {
		margin-bottom: var(--space-2);
	}

	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-3);
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin-bottom: var(--space-4);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.lede {
		max-width: var(--measure);
		margin-bottom: var(--space-2);
		font-size: var(--text-sm);
	}

	code {
		font-family: var(--font-mono);
		font-size: 0.875em;
	}

	section {
		padding-top: var(--space-6);
		border-top: 1px solid var(--line);
		margin-bottom: var(--space-6);
	}

	.closing {
		max-width: var(--measure);
		padding-top: var(--space-5);
		border-top: 1px solid var(--line);
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
