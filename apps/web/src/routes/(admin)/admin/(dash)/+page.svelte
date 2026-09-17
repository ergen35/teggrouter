<script lang="ts">
	import OverviewStats from '#lib/components/admin/OverviewStats.svelte';
	import QueueSummary from '#lib/components/admin/QueueSummary.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';

	let { data } = $props();
</script>

<svelte:head><title>Overview — teggrouter admin</title></svelte:head>

<h1>Overview</h1>

{#if data.role === 'moderator'}
	<p class="lede">
		You can answer support tickets and read the model catalogue. Anything that needs a ban goes to
		an admin through the report action on the ticket. Nobody can refund credits.
	</p>
{/if}

<!--
	Its own boundary, and the first thing on the page for both roles: the queue is the only part
	of this zone where something is waiting on a person.
-->
<section>
	<svelte:boundary>
		{#snippet pending()}
			<Skeleton height="5rem" label="Loading the support queue" />
		{/snippet}
		{#snippet failed(failure)}
			<p class="failed" role="alert">
				The support queue could not be read. {failure instanceof Error ? failure.message : ''}
			</p>
		{/snippet}

		<QueueSummary role={data.role} />
	</svelte:boundary>
</section>

{#if data.role === 'admin'}
	<section>
		<svelte:boundary>
			{#snippet pending()}
				<Skeleton height="12rem" label="Loading platform figures" />
			{/snippet}
			{#snippet failed(failure)}
				<p class="failed" role="alert">
					The platform figures could not be read. {failure instanceof Error ? failure.message : ''}
				</p>
			{/snippet}

			<OverviewStats />
		</svelte:boundary>
	</section>
{/if}

<style>
	h1 {
		margin-bottom: var(--space-4);
	}

	.lede {
		max-width: var(--measure);
		color: var(--muted);
		margin-bottom: var(--space-6);
	}

	section {
		padding-bottom: var(--space-6);
		margin-bottom: var(--space-6);
		border-bottom: 1px solid var(--line);
	}

	section:last-child {
		border-bottom: 0;
	}

	.failed {
		color: var(--danger);
		font-size: var(--text-sm);
	}
</style>
