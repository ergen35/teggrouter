<script lang="ts">
	import Badge from '#lib/components/ui/Badge.svelte';
	import type { TicketStatus } from '#lib/remote/support.remote';

	type Props = { status: TicketStatus };

	let { status }: Props = $props();

	/*
	 * Labelled from the reader's side rather than from the database's. `pending` means the
	 * ticket is waiting on them, which is the only one of the three that asks for anything —
	 * so it is the only one that takes a colour.
	 */
	const LABELS: Record<TicketStatus, string> = {
		open: 'Open',
		pending: 'Needs your reply',
		closed: 'Closed'
	};

	const TONES = { open: 'neutral', pending: 'warning', closed: 'neutral' } as const;
</script>

<Badge tone={TONES[status]}>{LABELS[status]}</Badge>
