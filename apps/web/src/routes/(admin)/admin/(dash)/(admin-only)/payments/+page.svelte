<script lang="ts">
	import PaymentsTable from '#lib/components/admin/PaymentsTable.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Pagination from '#lib/components/ui/Pagination.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import { listPayments, type PaymentStatusFilter } from '#lib/remote/admin-metrics.remote';

	const STATUSES = [
		{ value: 'all', label: 'All' },
		{ value: 'succeeded', label: 'Succeeded' },
		{ value: 'pending', label: 'Pending' },
		{ value: 'failed', label: 'Failed' }
	] as const;

	/* `all` is the default, so the first render shows the whole table rather than a filtered
	   view nobody chose. */
	let status = $state<PaymentStatusFilter>('all');
	let page = $state(1);

	const filter = $derived({ status, page });

	/** How the current filter reads inside a sentence: "1 failed payment", not "1 Failed". */
	const word = $derived(
		STATUSES.find((option) => option.value === status)?.label.toLowerCase() ?? ''
	);

	function pick(next: PaymentStatusFilter) {
		status = next;
		// A page number from one filter means nothing under another.
		page = 1;
	}

	/*
	 * What a rejected query hands the boundary is whatever the server threw: `error()` from the
	 * admin guard arrives with its sentence on `body`, anything else as a plain `Error`. Neither
	 * shape is promised at runtime, so this prints the message it finds and a sentence of its own
	 * when it finds none — never `[object Object]`.
	 */
	function errorText(failure: unknown): string {
		const thrown = failure as { body?: { message?: unknown }; message?: unknown } | null;
		if (typeof thrown?.body?.message === 'string') return thrown.body.message;
		if (typeof thrown?.message === 'string') return thrown.message;
		return 'The payments could not be loaded.';
	}

	/*
	 * A rejected query stays rejected under the same key, so resetting the boundary alone would
	 * re-render straight back into the same failure without asking the server anything.
	 * `refresh()` is what makes the request again; when it fails too, the boundary catches it and
	 * the panel comes back rather than the error escaping the page.
	 */
	async function retry(reset: () => void) {
		try {
			await listPayments(filter).refresh();
		} catch {
			// Nothing to add: the boundary is about to render this same failure again.
		}

		reset();
	}
</script>

<svelte:head><title>Payments — teggrouter admin</title></svelte:head>

<h1>Payments</h1>

<p class="lede">
	Every top-up DodoPayments has reported, newest first. The reference on each row is the payment's
	id at DodoPayments — it is the only thing worth quoting when asking them about it.
</p>

<p class="lede last">
	Nothing here can be changed. teggrouter does not refund, and DodoPayments holds no credit logic —
	a payment taken in error is put right with a credit adjustment on the account, not from this page.
</p>

<!-- Outside the boundary, so the filter never disappears while the page behind it loads. -->
<div class="statuses" role="group" aria-label="Filter by status">
	{#each STATUSES as option (option.value)}
		<button
			type="button"
			class:active={status === option.value}
			aria-pressed={status === option.value}
			onclick={() => pick(option.value)}
		>
			{option.label}
		</button>
	{/each}
</div>

<svelte:boundary>
	{#snippet pending()}
		<Skeleton height="20rem" label="Loading payments" />
	{/snippet}

	<!--
		A query rejects for reasons the page cannot rule out — a caller who is staff but not an
		admin, a database that is down. A boundary with only a `pending` snippet catches nothing,
		so the rejection would replace the whole page with the generic error page rather than
		leaving the filter and this panel in place.
	-->
	{#snippet failed(failure, reset)}
		<div class="failure" role="alert">
			<p class="reason">{errorText(failure)}</p>
			<p>No payments were read, so none are listed.</p>
			<div class="actions">
				<Button variant="secondary" onclick={() => retry(reset)}>Try again</Button>
			</div>
		</div>
	{/snippet}

	<!--
		An `{#await}` and not a `$derived(await …)`: the filter is the query's argument — a new key,
		so a new promise. The reactive form is what a `form()` or `command()` would demand, and
		there is neither here. The one `refresh()` belongs to `retry`, and what re-reads the query
		after it is the boundary reset, not this block — an `{#await}` never reacts to a refresh.
	-->
	{#await listPayments(filter) then result}
		{#if result.total === 0}
			<div class="empty">
				{#if status === 'all' || result.counts.all === 0}
					<!--
						A filtered view of an empty table falls through to this sentence: "no failed
						payments of none at all" is a worse answer than "no payments yet".
					-->
					<p>
						No payments yet. A row appears here as soon as DodoPayments reports a checkout, whether
						it succeeds or not.
					</p>
				{:else}
					<p>
						No {word} payments. There {result.counts.all === 1 ? 'is' : 'are'}
						{result.counts.all} payment{result.counts.all === 1 ? '' : 's'} in total.
					</p>
					<div class="actions">
						<Button variant="ghost" onclick={() => pick('all')}>Show all payments</Button>
					</div>
				{/if}
			</div>
		{:else}
			<p class="summary">
				{#if status === 'all'}
					{result.counts.all} payment{result.counts.all === 1 ? '' : 's'} in total —
					{result.counts.succeeded} succeeded, {result.counts.pending} pending,
					{result.counts.failed} failed.
				{:else}
					Showing {result.total}
					{word} payment{result.total === 1 ? '' : 's'} of
					{result.counts.all} in total.
				{/if}
			</p>

			<PaymentsTable rows={result.rows} />

			<div class="pager">
				<Pagination page={result.page} pageCount={result.pageCount} onchange={(p) => (page = p)} />
			</div>
		{/if}
	{/await}
</svelte:boundary>

<style>
	h1 {
		margin-bottom: var(--space-3);
	}

	.lede {
		max-width: var(--measure);
		color: var(--muted);
		margin-bottom: var(--space-2);
	}

	.lede.last {
		margin-bottom: var(--space-5);
	}

	.statuses {
		display: flex;
		/* One shared hairline between segments rather than two abutting borders. */
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		overflow: hidden;
		width: fit-content;
		margin-bottom: var(--space-5);
	}

	.statuses button {
		height: 2.375rem;
		padding: 0 var(--space-3);
		border: 0;
		border-left: 1px solid var(--line);
		background: var(--bg);
		color: var(--muted);
		font: inherit;
		font-size: var(--text-sm);
		cursor: pointer;
	}

	.statuses button:first-child {
		border-left: 0;
	}

	.statuses button:hover {
		background: var(--surface);
		color: var(--text);
	}

	.statuses button.active {
		background: var(--surface);
		color: var(--text);
		font-weight: 500;
		box-shadow: inset 0 -2px 0 var(--accent);
	}

	.summary {
		color: var(--muted);
		font-size: var(--text-sm);
		max-width: var(--measure);
		margin-bottom: var(--space-4);
	}

	.pager {
		margin-top: var(--space-5);
		display: flex;
		justify-content: flex-end;
	}

	.empty {
		max-width: var(--measure);
		padding: var(--space-6) 0;
	}

	.empty p {
		margin-bottom: var(--space-2);
	}

	.failure {
		max-width: var(--measure);
		padding: var(--space-4);
		border: 1px solid var(--danger);
		border-radius: var(--radius-md);
		background: var(--surface);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.reason {
		color: var(--text);
		margin-bottom: var(--space-2);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-4);
	}
</style>
