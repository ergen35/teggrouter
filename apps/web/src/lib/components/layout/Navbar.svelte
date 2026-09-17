<script lang="ts">
	import Logo from './Logo.svelte';
	import NavLink from './NavLink.svelte';
	import Button from '../ui/Button.svelte';

	type Props = { signedIn?: boolean };

	let { signedIn = false }: Props = $props();
</script>

<header>
	<div class="inner">
		<Logo />

		<nav aria-label="Main">
			<NavLink href="/models">Models</NavLink>
			<NavLink href="/docs/integrations">Docs</NavLink>
			<NavLink href="/pricing">Pricing</NavLink>
		</nav>

		<div class="actions">
			{#if signedIn}
				<Button size="sm" href="/dashboard">Dashboard</Button>
			{:else}
				<!--
					Both offered, neither shouting: the accent belongs to the one action a page is
					built around, and on the public site that is buying credits, not registering.
				-->
				<a class="secondary-action" href="/signup">Create account</a>
				<Button size="sm" href="/login">Sign in</Button>
			{/if}
		</div>
	</div>
</header>

<style>
	header {
		border-bottom: 1px solid var(--line);
	}

	.inner {
		max-width: var(--page-max);
		margin: 0 auto;
		padding: var(--space-3) var(--space-4);
		display: flex;
		align-items: center;
		gap: var(--space-6);
	}

	nav {
		display: flex;
		gap: var(--space-5);
		/* Three items fit at any width worth supporting; no disclosure needed. */
		overflow-x: auto;
	}

	.actions {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		margin-left: auto;
	}

	.secondary-action {
		color: var(--muted);
		font-size: var(--text-sm);
		text-decoration: none;
		white-space: nowrap;
	}

	.secondary-action:hover {
		color: var(--text);
	}
</style>
