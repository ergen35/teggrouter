<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { setModelActive } from '#lib/remote/admin-models.remote';

	type Props = { slug: string; displayName: string; isActive: boolean };

	let { slug, displayName, isActive }: Props = $props();

	/*
	 * One form instance per model. Without `.for(slug)` every row shares a single form, so one
	 * row's pending state and issues appear on all eight of them and the second click lands on
	 * whichever row submitted first.
	 */
	const toggle = $derived(setModelActive.for(slug));
</script>

<!--
	The control for a row, not the row itself: a component that emitted a `<tr>` would own a
	column count and an ordering it cannot see from here.
-->
<form {...toggle} class="toggle">
	<input {...toggle.fields.slug.as('hidden', slug)} />

	<!--
		`aria-describedby` points at whichever sentence above the table describes the direction this
		button goes in — deactivating hides a model, activating publishes it, and they are not the
		same warning. Several buttons referencing one id is how a sentence reaches every switch
		without being repeated on each row.

		The `as('submit', …)` spread goes last so its `type`, `name` and `value` land on the
		`<button>` through `Button`'s `...rest`.
	-->
	<Button
		size="sm"
		variant={isActive ? 'danger' : 'secondary'}
		loading={Boolean(toggle.pending)}
		aria-describedby={isActive ? 'deactivate-note' : 'activate-note'}
		{...toggle.fields.intent.as('submit', isActive ? 'deactivate' : 'activate')}
	>
		{isActive ? 'Deactivate' : 'Activate'}<span class="visually-hidden"> {displayName}</span>
	</Button>

	<!--
		Both fields are set by this component, so an issue should never surface. Rendered anyway:
		an `allIssues()` that is never rendered is a button that does nothing and leaves no trace
		on screen or in the log.
	-->
	{#each toggle.fields.allIssues() ?? [] as issue (issue.message)}
		<p class="issue" role="alert">{issue.message}</p>
	{/each}
</form>

<style>
	.toggle {
		display: inline-block;
	}

	.issue {
		margin-top: var(--space-2);
		color: var(--danger);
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
