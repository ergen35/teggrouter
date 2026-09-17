<script lang="ts">
	import Logo from './Logo.svelte';
	import NavLink from './NavLink.svelte';
	import NotificationBell from '#lib/components/notifications/NotificationBell.svelte';
	import UserMenu from './UserMenu.svelte';

	type Props = { email: string; staff?: boolean };

	let { email, staff = false }: Props = $props();
</script>

<header>
	<div class="inner">
		<Logo href="/dashboard" />

		<nav aria-label="Account">
			<NavLink href="/dashboard">Dashboard</NavLink>
			<NavLink href="/credits">Credits</NavLink>
			<NavLink href="/usage">Usage</NavLink>
			<NavLink href="/api-keys">API keys</NavLink>
			<NavLink href="/support">Support</NavLink>
		</nav>

		<div class="actions">
			<!--
				Its own boundary, with nothing in the pending state. The bell reads a query, and
				without this the whole navigation — including the links — would wait on it before
				appearing on every page.
			-->
			<svelte:boundary>
				{#snippet pending()}
					<span class="bell-placeholder" aria-hidden="true"></span>
				{/snippet}
				<NotificationBell />
			</svelte:boundary>
			<UserMenu {email} {staff} />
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
		gap: var(--space-5);
		flex-wrap: wrap;
	}

	/* Reserves the bell's footprint so the account menu does not jump sideways when it lands. */
	.bell-placeholder {
		display: inline-block;
		width: 2.25rem;
		height: 2.25rem;
	}

	nav {
		display: flex;
		gap: var(--space-5);
		order: 3;
		width: 100%;
	}

	/*
	 * Five destinations fit beside the logo on a laptop. Below that they take their own row
	 * rather than collapsing into a hamburger — the sections are the product's shape, and
	 * hiding them behind a button costs a tap on every visit to save one line of height.
	 */
	@media (min-width: 52rem) {
		nav {
			order: 0;
			width: auto;
		}
	}

	.actions {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
</style>
