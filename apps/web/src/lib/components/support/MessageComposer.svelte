<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import AttachmentUploader from './AttachmentUploader.svelte';
	import type { replyToTicket } from '#lib/remote/support.remote';
	import type { replyToTicketAsStaff } from '#lib/remote/admin-support.remote';

	/*
	 * The two reply forms as a union. `import type` of a value binding is erased at build, so
	 * the customer's page does not pull the admin module into its bundle to satisfy a type.
	 * Both schemas carry the same three field names — `ticketId`, `body`, `attachments` — on
	 * purpose: that is what lets one composer render both sides.
	 */
	type ReplyForm = typeof replyToTicket | typeof replyToTicketAsStaff;

	/*
	 * §7bis names a `readOnlyContext` prop. What actually differs between the two sides is the
	 * wording, not read-only-ness — both sides write — so the prop is `side` instead.
	 */
	type Props = {
		form: ReplyForm;
		ticketId: string;
		/** Which side is writing. The two sides are not told the same things. */
		side: 'user' | 'staff';
		/** Where this deployment keeps uploaded files. */
		storage: 'r2' | 'local';
		/** What sending will do, written by the page, which knows the ticket's state. */
		consequence?: string;
		/** A second line under it, for anything else the page has to add. */
		note?: string;
	};

	let { form, ticketId, side, storage, consequence, note }: Props = $props();
</script>

<!--
	A form rather than a command: the reply is the one action that has to work on a page whose
	JavaScript never arrived.

	`enctype` after the spread, not instead of it: without it the browser posts the filenames
	and leaves the bytes behind.
-->
<form {...form} enctype="multipart/form-data">
	<label for="reply-body">{side === 'staff' ? 'Your reply' : 'Reply'}</label>
	<input {...form.fields.ticketId.as('hidden', ticketId)} />
	<textarea
		{...form.fields.body.as('text')}
		id="reply-body"
		rows={side === 'staff' ? 6 : 5}
		maxlength="5000"></textarea>

	<AttachmentUploader {form} {storage} />

	{#each form.fields.allIssues() ?? [] as issue (issue.message)}
		<p class="issue" role="alert">{issue.message}</p>
	{/each}

	<!-- Only the failure is drawn. A reply that went through is on screen already, in the
	     thread above. -->
	{#if form.result && !form.result.ok}
		<p class="issue" role="alert">{form.result.message}</p>
	{/if}

	{#if consequence}<p class="consequence">{consequence}</p>{/if}
	{#if note}<p class="note">{note}</p>{/if}

	<Button variant="primary" type="submit" loading={Boolean(form.pending)}>Send reply</Button>
</form>

<style>
	form {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		max-width: var(--measure);
	}

	label {
		margin-bottom: var(--space-2);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	textarea {
		width: 100%;
		padding: var(--space-2) var(--space-3);
		margin-bottom: var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: var(--text-base);
		line-height: 1.6;
		resize: vertical;
	}

	.issue {
		margin-bottom: var(--space-3);
		color: var(--danger);
		font-size: var(--text-sm);
	}

	.consequence {
		margin: 0 0 var(--space-3);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.note {
		margin: 0 0 var(--space-4);
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
