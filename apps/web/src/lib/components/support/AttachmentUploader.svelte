<script lang="ts">
	import {
		ATTACHMENT_ACCEPT,
		ATTACHMENT_TYPES_SENTENCE,
		checkAttachmentClaim,
		formatAttachmentSize,
		MAX_ATTACHMENT_BYTES,
		MAX_ATTACHMENTS_PER_MESSAGE
	} from '#lib/config/attachments';
	import type { replyToTicket } from '#lib/remote/support.remote';
	import type { replyToTicketAsStaff } from '#lib/remote/admin-support.remote';

	/* Restated rather than imported from the composer: two lines of erased type against a
	   type-only circular import between the two files. */
	type ReplyForm = typeof replyToTicket | typeof replyToTicketAsStaff;

	type Props = { form: ReplyForm; storage: 'r2' | 'local' };

	let { form, storage }: Props = $props();

	/** What the browser can tell us about each chosen file. The server checks all of it again. */
	type Chosen = { name: string; note: string; bad: boolean };

	let chosen = $state<Chosen[]>([]);

	function inspect(input: HTMLInputElement) {
		chosen = Array.from(input.files ?? []).map((file) => {
			const verdict = checkAttachmentClaim(file.name, file.size);
			return verdict.ok
				? { name: file.name, note: formatAttachmentSize(file.size), bad: false }
				: { name: file.name, note: verdict.message, bad: true };
		});
	}

	let root: HTMLFieldSetElement | null = $state(null);

	/*
	 * Kit resets the form after a submission that went through, which empties the file input.
	 * The notes beside it have to go at the same moment or they describe files that are no
	 * longer attached. The listener goes on the owning form because `reset` fires there and this
	 * fieldset never sees it.
	 */
	$effect(() => {
		const owner = root?.form;
		if (!owner) return;

		const clear = () => {
			chosen = [];
		};

		owner.addEventListener('reset', clear);
		return () => owner.removeEventListener('reset', clear);
	});
</script>

<fieldset bind:this={root}>
	<legend>Attachments</legend>

	<p class="limits">
		Optional. Up to {MAX_ATTACHMENTS_PER_MESSAGE} files, {formatAttachmentSize(
			MAX_ATTACHMENT_BYTES
		)} each. Attach {ATTACHMENT_TYPES_SENTENCE}.
	</p>

	<!--
		Both branches admit something, which is the point. The R2 driver is a stub that throws, so
		configuring R2_ACCOUNT_ID is the one setting under which an upload cannot work at all — and
		before this branch existed that was also the only setting with no notice, so the deployment
		that looked healthiest was the broken one.
	-->
	{#if storage === 'local'}
		<p class="sandbox" role="status">
			No object storage is configured on this deployment. Files attached here are written to this
			server's own disk rather than to a bucket, and a redeployment that replaces the machine takes
			them with it.
		</p>
	{:else}
		<p class="sandbox" role="alert">
			R2 is configured but its driver is not written yet, so attaching a file will fail and the
			message will not be sent. Send the reply without one, or clear <code>R2_ACCOUNT_ID</code> to fall
			back to this server's disk.
		</p>
	{/if}

	<label for="attachments">Files</label>
	<!--
		One multi-file input rather than a row of single ones. Kit drops the empty part a file
		input submits when nobody picked anything, so three separate inputs with the second one
		filled arrive as an array with a hole at index 0 — which the schema then rejects with a
		message about a missing file nobody left out. A `multiple` input arrives packed.

		`accept` filters the picker and nothing more. The server opens the file and reads its
		leading bytes, because an extension is a claim.
	-->
	<input
		{...form.fields.attachments.as('file multiple')}
		id="attachments"
		accept={ATTACHMENT_ACCEPT}
		onchange={(event) => inspect(event.currentTarget)}
	/>

	{#if chosen.length > MAX_ATTACHMENTS_PER_MESSAGE}
		<p class="issue" role="alert">
			{chosen.length} files chosen. At most {MAX_ATTACHMENTS_PER_MESSAGE} go with one message — send the
			rest in a second reply.
		</p>
	{/if}

	{#if chosen.length > 0}
		<ul>
			{#each chosen as file, index (index)}
				<li class:bad={file.bad}>
					<span class="name">{file.name}</span>
					<span class="note">{file.note}</span>
				</li>
			{/each}
		</ul>
	{/if}
</fieldset>

<style>
	fieldset {
		border: 0;
		padding: 0;
		margin: 0 0 var(--space-4);
		max-width: var(--measure);
	}

	legend {
		padding: 0;
		margin-bottom: var(--space-2);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	.limits {
		margin: 0 0 var(--space-3);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	/* The same notice the API keys page uses for a driver that is not the real one. */
	.sandbox {
		margin: 0 0 var(--space-4);
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in oklch, var(--warning) 40%, var(--line));
		border-radius: var(--radius-md);
		color: var(--warning);
		font-size: var(--text-sm);
	}

	label {
		display: block;
		margin-bottom: var(--space-1);
		font-size: var(--text-sm);
		color: var(--muted);
	}

	/* A file input is a control people tap; 44px keeps it at the size a thumb expects. */
	input {
		display: block;
		width: 100%;
		min-height: 2.75rem;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: var(--text-sm);
	}

	ul {
		margin: var(--space-2) 0 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		gap: var(--space-2);
		margin-top: var(--space-1);
		font-size: var(--text-sm);
	}

	.name {
		font-family: var(--font-mono);
		color: var(--text);
	}

	.note {
		color: var(--muted);
	}

	li.bad .note {
		color: var(--danger);
	}

	.issue {
		margin: var(--space-2) 0 0;
		color: var(--danger);
		font-size: var(--text-sm);
	}
</style>
