<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { formatDateTime } from '#lib/utils/dates';
	import { renderModelDocPreview, saveModelDoc } from '#lib/remote/admin-models.remote';

	type Props = {
		slug: string;
		contentMd: string;
		html: string;
		isTemplate: boolean;
		updatedAt: Date | null;
		updatedByEmail: string | null;
	};

	let { slug, contentMd, html, isTemplate, updatedAt, updatedByEmail }: Props = $props();

	/*
	 * `.for(slug)` although only one model is edited at a time. The form function is a module
	 * singleton: without an instance per model, an unsaved draft and the "Saved." line follow you
	 * from one model's edit page to the next, and the next save writes the first model's
	 * description onto the second.
	 */
	const save = $derived(saveModelDoc.for(slug));

	/*
	 * Read off the field rather than mirrored into `$state`. `value()` already tracks what is
	 * typed, so there is nothing to keep in sync, and a `$state(contentMd)` seed would capture
	 * the first prop value and ignore every refresh after it. It returns undefined until the
	 * textarea is touched, which is what the fallback is for.
	 */
	const draft = $derived(save.fields.contentMd.value() ?? contentMd);

	// Seeded from the prop on purpose, and deliberately not tracking it: the effect below owns the
	// pane from the first keystroke on, and re-seeding mid-edit would drop a rendered preview.
	// svelte-ignore state_referenced_locally
	let preview = $state(html);
	let previewFailed = $state(false);

	/*
	 * Two debounced renders can resolve in either order, and the older one landing last would
	 * silently replace the newer preview — stale content with no error, which is worse than a
	 * blank pane. Every response carries the number it was issued with and is dropped unless it
	 * is still the newest.
	 */
	let seq = 0;

	$effect(() => {
		const markdown = draft;

		// The stored text was already rendered on the server, so asking for it again costs a
		// round trip to be handed back the string we started with. Reverting an edit lands here.
		if (markdown === contentMd) {
			seq++;
			preview = html;
			previewFailed = false;
			return;
		}

		// A preview one keystroke behind is worse than a preview that arrives late.
		const timer = setTimeout(async () => {
			const mine = ++seq;
			try {
				const { html: rendered } = await renderModelDocPreview({ contentMd: markdown });
				if (mine !== seq) return;
				preview = rendered;
				previewFailed = false;
			} catch {
				// Kept rather than cleared: the pane goes on showing the last draft that rendered,
				// and the line above it says that is what you are looking at.
				if (mine === seq) previewFailed = true;
			}
		}, 400);

		return () => clearTimeout(timer);
	});
</script>

{#if isTemplate}
	<p class="template" role="status">
		This model has no description yet. The box starts from the standard outline — replace the italic
		lines before you save. They are written to look unfinished, and they will appear on the public
		page exactly as they are if you leave them.
	</p>
{/if}

{#if updatedAt}
	<p class="meta">
		Last saved {formatDateTime(updatedAt)}{updatedByEmail ? ` by ${updatedByEmail}` : ''}.
	</p>
{/if}

<form {...save} class="editor">
	<input {...save.fields.slug.as('hidden', slug)} />

	<div class="panes">
		<div class="pane">
			<label for="doc-md">Markdown</label>
			<textarea
				{...save.fields.contentMd.as('text', contentMd)}
				id="doc-md"
				rows="26"
				spellcheck="true"></textarea>
		</div>

		<div class="pane">
			<h3>Preview</h3>
			<p class="note">
				Rendered on the server by the same code that renders <code>/models/{slug}</code>, sanitiser
				included. Anything missing here is missing there too.
			</p>

			{#if previewFailed}
				<p class="issue" role="alert">
					The preview could not be refreshed. What is below is the last version that rendered.
				</p>
			{/if}

			<!--
				The one place raw HTML is injected here. It comes from `render-model-doc`, which runs
				the markdown through rehype-sanitize on the server; three tests assert that script
				tags, event handlers and `javascript:` URLs do not survive it.
			-->
			<!-- eslint-disable-next-line svelte/no-at-html-tags -->
			<div class="doc">{@html preview}</div>

			{#if preview.trim() === ''}
				<p class="note">Nothing to preview yet.</p>
			{/if}
		</div>
	</div>

	<p class="consequence">
		Saving replaces the description at <code>/models/{slug}</code> for everyone, immediately. The text
		that is there now is not kept anywhere.
	</p>

	<Button variant="primary" type="submit" loading={Boolean(save.pending)}>Save description</Button>

	{#each save.fields.allIssues() ?? [] as issue (issue.message)}
		<p class="issue" role="alert">{issue.message}</p>
	{/each}

	{#if save.result?.ok}
		<p class="saved" role="status">Saved.</p>
	{/if}
</form>

<style>
	.template,
	.meta {
		max-width: var(--measure);
		margin-bottom: var(--space-4);
		font-size: var(--text-sm);
	}

	.template {
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in oklch, var(--warning) 40%, var(--line));
		border-radius: var(--radius-md);
		color: var(--warning);
	}

	.meta {
		color: var(--muted);
	}

	.panes {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-5);
		margin-bottom: var(--space-4);
	}

	/* One column under the width where two of them stop being readable side by side. */
	@media (max-width: 52rem) {
		.panes {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	label,
	h3 {
		display: block;
		margin: 0 0 var(--space-2);
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	textarea {
		width: 100%;
		min-height: 34rem;
		padding: var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font-family: var(--font-mono);
		font-size: var(--text-sm);
		line-height: 1.6;
		resize: vertical;
	}

	.note {
		margin: 0 0 var(--space-3);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	code {
		font-family: var(--font-mono);
		font-size: 0.875em;
	}

	/* The preview reads as the public page, not as a second design: these rules are the ones
	   `ModelDetail.svelte` applies to the same HTML. */
	.doc :global(h2) {
		font-size: var(--text-md);
		margin-top: var(--space-6);
		margin-bottom: var(--space-2);
	}

	.doc :global(p),
	.doc :global(li) {
		color: var(--muted);
	}

	.doc :global(code) {
		padding: 0.1em 0.3em;
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		font-size: 0.875em;
	}

	.consequence {
		max-width: var(--measure);
		margin-bottom: var(--space-4);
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
