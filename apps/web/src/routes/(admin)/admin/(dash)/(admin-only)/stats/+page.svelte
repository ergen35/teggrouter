<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import DateRangePicker from '#lib/components/ui/DateRangePicker.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import GlobalStatsCards from '#lib/components/admin/GlobalStatsCards.svelte';
	import TopUsersTable from '#lib/components/admin/TopUsersTable.svelte';
	import UsageByModelChart from '#lib/components/admin/UsageByModelChart.svelte';
	import { getPlatformStats } from '#lib/remote/admin-metrics.remote';
	import { MAX_DAYS } from '#lib/utils/usage-range';

	const isoDay = (d: Date) => d.toISOString().slice(0, 10);

	const PRESETS = [7, 30, 90] as const;

	/* Thirty days: long enough to show a trend, short enough that a quiet week still shows. */
	let to = $state(isoDay(new Date()));
	let from = $state(isoDay(new Date(Date.now() - 29 * 86_400_000)));

	const range = $derived({ from, to });

	/*
	 * The preset logic of `UsageFilterBar`, rewritten rather than imported: that component is
	 * shaped for one account — it carries a model select built from that account's own history,
	 * which the platform view has no equivalent of.
	 */
	function lastDays(days: number) {
		const end = new Date();
		from = isoDay(new Date(end.getTime() - (days - 1) * 86_400_000));
		to = isoDay(end);
	}

	/** Days in the range, both ends counted — the same span the query caps at `MAX_DAYS`. */
	const spanDays = $derived(Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1);

	/** Which preset, if any, the current range happens to match — so the bar reflects the state. */
	const activePreset = $derived.by(() => {
		if (to !== isoDay(new Date())) return null;
		return PRESETS.find((days) => days === spanDays) ?? null;
	});

	/*
	 * The From input carries a `max` but no `min`, so a range of several years is two clicks away.
	 * Asking for one anyway costs a rejected query, and the cap is the same constant on both sides
	 * — so the page states the limit and leaves the picker where the admin can fix it.
	 */
	const tooWide = $derived(spanDays > MAX_DAYS);

	/*
	 * What a rejected query hands the boundary is whatever the server threw: `error()` from the
	 * admin guard or from the range check arrives with its sentence on `body`, anything else as a
	 * plain `Error`. Neither shape is promised at runtime, so this prints the message it finds and
	 * a sentence of its own when it finds none — never `[object Object]`.
	 */
	function errorText(failure: unknown): string {
		const thrown = failure as { body?: { message?: unknown }; message?: unknown } | null;
		if (typeof thrown?.body?.message === 'string') return thrown.body.message;
		if (typeof thrown?.message === 'string') return thrown.message;
		return 'These stats could not be loaded.';
	}

	/*
	 * A rejected query stays rejected under the same key, so resetting the boundary alone would
	 * re-render straight back into the same failure without asking the server anything.
	 * `refresh()` is what makes the request again; when it fails too, the boundary catches it and
	 * the panel comes back rather than the error escaping the page.
	 */
	async function retry(reset: () => void) {
		try {
			await getPlatformStats(range).refresh();
		} catch {
			// Nothing to add: the boundary is about to render this same failure again.
		}

		reset();
	}
</script>

<svelte:head><title>Stats — teggrouter admin</title></svelte:head>

<h1>Platform stats</h1>

<p class="lede">
	Every figure below is counted from rows in the range you pick. Days start and end at 00:00 UTC, so
	the same range means the same thing to everyone reading it.
</p>

<div class="bar">
	<div class="presets" role="group" aria-label="Quick ranges">
		{#each PRESETS as days (days)}
			<button
				type="button"
				class:active={activePreset === days}
				aria-pressed={activePreset === days}
				onclick={() => lastDays(days)}
			>
				{days} days
			</button>
		{/each}
	</div>

	<DateRangePicker bind:from bind:to legend="Stats date range" />
</div>

{#if tooWide}
	<div class="notice" role="status">
		<p>
			This range covers {spanDays.toLocaleString('en-US')} days. Stats are counted over {MAX_DAYS}
			days or fewer, so nothing was read for it. Move the start date forward, or go back to the last 30
			days.
		</p>
		<div class="actions">
			<Button variant="secondary" onclick={() => lastDays(30)}>Use the last 30 days</Button>
		</div>
	</div>
{:else}
	<svelte:boundary>
		{#snippet pending()}
			<div class="loading">
				<Skeleton height="6rem" label="Loading platform stats" />
				<Skeleton height="14rem" />
			</div>
		{/snippet}

		<!--
			A query rejects for reasons the page cannot rule out — a caller who is staff but not an
			admin, a range the server refuses, a database that is down. Without this snippet the
			boundary passes the rejection on and the whole page, range picker included, is replaced
			by the generic error page; after the first load there is not even a navigation to go
			back to. The controls below put the admin back on a range that works.
		-->
		{#snippet failed(failure, reset)}
			<div class="failure" role="alert">
				<p class="reason">{errorText(failure)}</p>
				<p>No figures were read for this range, so none are shown.</p>
				<div class="actions">
					<Button variant="secondary" onclick={() => retry(reset)}>Try again</Button>
					<!-- `retry`, not a bare `reset`: the failed range may already be the last 30 days. -->
					<Button
						variant="ghost"
						onclick={() => {
							lastDays(30);
							retry(reset);
						}}
					>
						Use the last 30 days
					</Button>
				</div>
			</div>
		{/snippet}

		<!--
			The range is the query's argument, so a new range is a new key and a new promise, which is
			what makes `{#await}` the correct form here. The one `refresh()` on the page belongs to
			`retry`, and what re-reads the query after it is the boundary reset, not this block — an
			`{#await}` never reacts to a refresh on its own.
		-->
		{#await getPlatformStats(range) then stats}
			<GlobalStatsCards totals={stats.totals} />

			<h2>Credits spent by model</h2>
			<p class="note">
				The twelve models with the most credits spent in this range. A model that has left the
				catalogue keeps the name the gateway reports for it.
			</p>
			<UsageByModelChart rows={stats.byModel} />

			<h2>Heaviest accounts</h2>
			<p class="note">
				The ten accounts that spent the most credits in this range, with request count breaking a
				tie. Requests made by accounts that have since been deleted are counted in the totals above
				but cannot be attributed to an account here.
			</p>
			<TopUsersTable rows={stats.topUsers} />
		{/await}
	</svelte:boundary>
{/if}

<style>
	h1 {
		margin-bottom: var(--space-3);
	}

	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-2);
		margin-top: var(--space-7);
	}

	.lede {
		max-width: var(--measure);
		color: var(--muted);
		margin-bottom: var(--space-5);
	}

	.note {
		color: var(--muted);
		font-size: var(--text-sm);
		max-width: var(--measure);
		margin-bottom: var(--space-4);
	}

	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-4);
		padding-bottom: var(--space-5);
		margin-bottom: var(--space-5);
		border-bottom: 1px solid var(--line);
	}

	.presets {
		display: flex;
		/* One shared hairline between segments rather than two abutting borders. */
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		overflow: hidden;
	}

	.presets button {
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

	.presets button:first-child {
		border-left: 0;
	}

	.presets button:hover {
		background: var(--surface);
		color: var(--text);
	}

	.presets button.active {
		background: var(--surface);
		color: var(--text);
		font-weight: 500;
		box-shadow: inset 0 -2px 0 var(--accent);
	}

	.loading {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
	}

	.notice,
	.failure {
		max-width: var(--measure);
		padding: var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: var(--surface);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.failure {
		border-color: var(--danger);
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
