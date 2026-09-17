<script lang="ts">
	import GlobalStatsCards from './GlobalStatsCards.svelte';
	import { getPlatformStats } from '#lib/remote/admin-metrics.remote';
	import { formatDate } from '#lib/utils/dates';

	/*
	 * Its own component so the query lives inside the `{#if role === 'admin'}` branch that
	 * renders it. `getPlatformStats` is behind `requireAdminActor`, so calling it from the page's
	 * top level would throw for a moderator on a page they are entitled to see.
	 */
	const DAY_MS = 86_400_000;
	const isoDay = (d: Date) => d.toISOString().slice(0, 10);

	const to = isoDay(new Date());
	const from = isoDay(new Date(Date.now() - 29 * DAY_MS));

	const stats = $derived(await getPlatformStats({ from, to }));
</script>

<h2>Last 30 days</h2>
<p class="range">{formatDate(from)} to {formatDate(to)}, UTC days.</p>

<GlobalStatsCards totals={stats.totals} />

<p class="more"><a href="/admin/stats">Stats over any range</a></p>

<style>
	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-1);
	}

	.range,
	.more {
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.range {
		margin-bottom: var(--space-4);
	}

	.more {
		margin-top: var(--space-4);
	}
</style>
