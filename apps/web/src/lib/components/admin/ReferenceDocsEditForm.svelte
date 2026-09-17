<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { saveReferenceDocs, type ReferenceLink } from '#lib/remote/admin-models.remote';

	type Props = { slug: string; links: ReferenceLink[]; unreadable: string | null };

	let { slug, links, unreadable }: Props = $props();

	type Row = { key: number; label: string; url: string };

	let nextKey = 0;

	/*
	 * Holds the row count and a stable key per row, not the live values — those live in the form
	 * fields. Seeded once on purpose: a refresh after a save must not renumber rows under the
	 * cursor, and by then these values and the saved ones are the same anyway.
	 */
	// svelte-ignore state_referenced_locally
	let rows = $state<Row[]>(links.map((link) => ({ key: nextKey++, ...link })));

	/*
	 * An instance per model. The form function is a module singleton, so without `.for(slug)` the
	 * rows typed for one model stay in the field store and land in the next model's form.
	 */
	const save = $derived(saveReferenceDocs.for(slug));
	const fields = $derived(save.fields);

	function addRow() {
		rows = [...rows, { key: nextKey++, label: '', url: '' }];
	}

	/*
	 * Kit indexes array fields by position, so splicing `rows` alone would leave row 2's typed
	 * text sitting at index 1 while row 2 itself moved there — every later row would show the
	 * one before it. Read every surviving value, drop the one, then write the survivors back at
	 * their new indices.
	 */
	function removeRow(index: number) {
		const previousCount = rows.length;

		const current = rows.map((row, i) => ({
			label: fields.links[i].label.value() ?? row.label,
			url: fields.links[i].url.value() ?? row.url
		}));

		current.splice(index, 1);

		rows = current.map((row) => ({ key: nextKey++, ...row }));
		current.forEach((row, i) => {
			fields.links[i].label.set(row.label);
			fields.links[i].url.set(row.url);
		});

		/*
		 * The indices the shorter list no longer covers still hold what was typed there, and
		 * `as(type, default)` renders a stored value over the default — that is what makes the
		 * re-indexing above work. Left alone, the next `Add a link` would come back carrying the
		 * link that was just removed, and a save would write it to the model again.
		 */
		for (let i = current.length; i < previousCount; i += 1) {
			fields.links[i].label.set('');
			fields.links[i].url.set('');
		}
	}

	/*
	 * `allIssues()` includes the per-row issues that the rows below already print. Rendering both
	 * lists puts one bad URL on screen twice and announces it twice, since both paragraphs carry
	 * `role="alert"`, and with several bad rows the bottom block repeats the whole set. What is
	 * left after the filter is the issues no row prints: the twelve-link cap, which belongs to
	 * the array rather than to any one row, and anything raised on the hidden slug.
	 */
	const rowIssueMessages = $derived.by(() => {
		const messages = rows.flatMap((row, i) => [
			...(fields.links[i].label.issues() ?? []),
			...(fields.links[i].url.issues() ?? [])
		]);
		return new Set(messages.map((issue) => issue.message));
	});

	const formIssues = $derived(
		(fields.allIssues() ?? []).filter((issue) => !rowIssueMessages.has(issue.message))
	);
</script>

<!--
	Nothing in `src/` reads `models.reference_docs` today — the public Pricing tab renders the
	pricing note and `doc_url` and nothing else. The helper text says that rather than promising
	a display another slice owns.
-->
<p class="help">
	Links to the provider's own documentation for this model. They are stored on the model record. The
	public model page does not display them yet — its Pricing tab shows the pricing note and the
	provider documentation link only.
</p>

{#if unreadable}
	<p class="warn" role="alert">
		The reference links already stored for this model are not label-and-URL pairs, so this form
		cannot show them as rows. They are printed below exactly as stored. Saving this form replaces
		them.
	</p>
	<pre class="raw">{unreadable}</pre>
{/if}

<form {...save}>
	<input {...fields.slug.as('hidden', slug)} />

	{#if rows.length === 0}
		<p class="empty">No reference links. Add one, or save as it is to leave the model with none.</p>
	{/if}

	{#each rows as row, index (row.key)}
		<fieldset>
			<legend class="visually-hidden">Reference link {index + 1}</legend>

			<div class="field">
				<label for="link-label-{row.key}">Label</label>
				<input {...fields.links[index].label.as('text', row.label)} id="link-label-{row.key}" />
				<!--
					Keyed by index, not by message: two rows with a bad URL produce the identical
					message and Svelte throws on the duplicate key. The single-value forms in this
					slice keep `(issue.message)` because no two of their fields can collide.
				-->
				{#each fields.links[index].label.issues() ?? [] as issue, i (i)}
					<p class="issue" role="alert">{issue.message}</p>
				{/each}
			</div>

			<div class="field">
				<label for="link-url-{row.key}">URL</label>
				<!--
					Rendered as an input value and never as an `<a href>`. The read schema is laxer
					than the write schema so a row saved before this form existed still shows, which
					means a stored `javascript:` URL can reach this component.
				-->
				<input
					{...fields.links[index].url.as('text', row.url)}
					id="link-url-{row.key}"
					inputmode="url"
					placeholder="https://"
				/>
				{#each fields.links[index].url.issues() ?? [] as issue, i (i)}
					<p class="issue" role="alert">{issue.message}</p>
				{/each}
			</div>

			<!-- `type="button"`: `Button` renders a `<button>` with no type, which inside a form submits. -->
			<div class="remove">
				<Button size="sm" variant="ghost" type="button" onclick={() => removeRow(index)}>
					Remove<span class="visually-hidden"> reference link {index + 1}</span>
				</Button>
			</div>
		</fieldset>
	{/each}

	<Button size="sm" variant="secondary" type="button" onclick={addRow}>Add a link</Button>

	<p class="consequence">
		Saving replaces every reference link on this model with the rows above. Removing all the rows
		and saving leaves the model with none.
	</p>

	<Button variant="primary" type="submit" loading={Boolean(save.pending)}>
		Save reference links
	</Button>

	<!--
		The per-row lists above say which row is wrong. This one catches everything they cannot
		reach, so that no issue can come back from the server with nowhere to land — a rejected
		submit with no message on screen is a button that does nothing.
	-->
	{#each formIssues as issue, i (i)}
		<p class="issue" role="alert">{issue.message}</p>
	{/each}

	{#if save.result?.ok}
		<p class="saved" role="status">Saved.</p>
	{/if}
</form>

<style>
	.help,
	.empty {
		max-width: var(--measure);
		margin-bottom: var(--space-4);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.warn {
		max-width: var(--measure);
		margin-bottom: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in oklch, var(--warning) 40%, var(--line));
		border-radius: var(--radius-md);
		color: var(--warning);
		font-size: var(--text-sm);
	}

	.raw {
		max-width: var(--measure);
		margin-bottom: var(--space-4);
		padding: var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--surface);
		font-family: var(--font-mono);
		font-size: var(--text-sm);
		overflow-x: auto;
	}

	form {
		max-width: 44rem;
	}

	fieldset {
		display: grid;
		grid-template-columns: 1fr 2fr;
		gap: var(--space-3);
		margin: 0 0 var(--space-3);
		padding: var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
	}

	@media (max-width: 40rem) {
		fieldset {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	label {
		display: block;
		margin-bottom: var(--space-2);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	input {
		width: 100%;
		height: 2.375rem;
		padding: 0 var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: var(--text-base);
	}

	.remove {
		grid-column: 1 / -1;
		justify-self: start;
	}

	.consequence {
		max-width: var(--measure);
		margin: var(--space-4) 0;
		font-size: var(--text-sm);
	}

	.issue {
		margin-top: var(--space-2);
		color: var(--danger);
		font-size: var(--text-sm);
	}

	.saved {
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
