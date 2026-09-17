<script lang="ts">
	import Table from '#lib/components/ui/Table.svelte';
	import { formatAttachmentSize } from '#lib/config/attachments';
	import { formatDateTime } from '#lib/utils/dates';
	import type { TicketAttachment } from '#lib/remote/attachments.remote';

	type Props = {
		attachments: TicketAttachment[];
		viewerIs: 'user' | 'staff';
		/** Only the staff side has a name to put on the customer's uploads. */
		requesterName?: string;
	};

	let { attachments, viewerIs, requesterName }: Props = $props();

	/*
	 * No staff member is named. `listTicketAttachments` answers both sides with one payload, so
	 * a name in it is a name the customer's browser holds whether it is drawn or not — the same
	 * reason `TicketThread` says "teggrouter support".
	 */
	function author(authorType: 'user' | 'staff') {
		if (viewerIs === 'user') return authorType === 'user' ? 'You' : 'teggrouter support';
		return authorType === 'user' ? (requesterName ?? 'The customer') : 'Staff';
	}
</script>

<!--
	No empty state, on purpose: a heading over an empty table on a ticket that never had a file
	is a section that says nothing. Both pages render this unconditionally so that they do not
	have to ask.
-->
{#if attachments.length > 0}
	<section>
		<h2>Files on this ticket</h2>
		<Table caption="Files attached to this ticket" hideCaption>
			<thead>
				<tr><th>File</th><th data-numeric>Size</th><th>Attached by</th><th>When</th></tr>
			</thead>
			<tbody>
				{#each attachments as file (file.id)}
					<tr>
						<!-- No `download` attribute. The route answers with
						     `Content-Disposition: attachment`, which decides this, and a link that asks
						     as well is a second opinion nobody consults. -->
						<td><a href="/attachments/{file.id}">{file.filename}</a></td>
						<td data-numeric>{formatAttachmentSize(file.sizeBytes)}</td>
						<td>{author(file.authorType)}</td>
						<td>{formatDateTime(file.createdAt)}</td>
					</tr>
				{/each}
			</tbody>
		</Table>
	</section>
{/if}

<style>
	section {
		max-width: var(--measure);
		margin-bottom: var(--space-6);
	}

	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-2);
	}
</style>
