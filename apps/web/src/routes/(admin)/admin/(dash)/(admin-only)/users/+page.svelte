<script lang="ts">
	import Pagination from '#lib/components/ui/Pagination.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import UserTable from '#lib/components/admin/UserTable.svelte';
	import { listUsers } from '#lib/remote/admin-users.remote';

	/** What is typed. */
	let search = $state('');
	/** What is queried. */
	let q = $state('');
	let page = $state(1);
	let timer: ReturnType<typeof setTimeout>;

	function onSearch(event: Event & { currentTarget: HTMLInputElement }) {
		search = event.currentTarget.value;
		clearTimeout(timer);
		// One query per pause, not one per keystroke. A new term always goes back to page 1:
		// staying on page 4 of the previous result set shows an empty page, which reads as
		// "no matches" for a search that in fact found plenty.
		timer = setTimeout(() => {
			q = search;
			page = 1;
		}, 250);
	}

	/*
	 * Awaited in a `$derived`, not in an `{#await}` block. The argument changing would be safe
	 * either way, but the reactive form also survives a `.refresh()`, and this page has no way
	 * to know whether a later action adds one.
	 */
	const result = $derived(await listUsers({ q, page }));
</script>

<svelte:head><title>Users — teggrouter admin</title></svelte:head>

<h1>Users</h1>

<p class="lede">
	Every account on the platform. Open one to adjust its credits, ban it, or build a data export for
	a request that came in on a support ticket.
</p>

<!-- Outside the boundary, so the field stays typeable while the list behind it reloads. -->
<div class="search">
	<label for="user-search">Search</label>
	<input
		id="user-search"
		type="search"
		value={search}
		oninput={onSearch}
		placeholder="Name or email"
		autocomplete="off"
		maxlength="120"
	/>
	<p class="hint">Matches any part of a name or an email address.</p>
</div>

<svelte:boundary>
	{#snippet pending()}
		<Skeleton height="18rem" label="Loading accounts" />
	{/snippet}

	{#if result.total > 0}
		{@const first = (result.page - 1) * result.pageSize + 1}
		<p class="count">
			Showing {first}–{first + result.rows.length - 1} of {result.total}
			account{result.total === 1 ? '' : 's'}.
		</p>
	{/if}

	<UserTable rows={result.rows} searchTerm={q} />

	<div class="pager">
		<Pagination page={result.page} pageCount={result.pageCount} onchange={(p) => (page = p)} />
	</div>
</svelte:boundary>

<style>
	h1 {
		margin-bottom: var(--space-3);
	}

	.lede {
		max-width: var(--measure);
		color: var(--muted);
		margin-bottom: var(--space-5);
	}

	.search {
		max-width: 24rem;
		margin-bottom: var(--space-5);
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

	.hint,
	.count {
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.hint {
		margin-top: var(--space-2);
	}

	.count {
		margin-bottom: var(--space-3);
	}

	.pager {
		margin-top: var(--space-4);
	}
</style>
