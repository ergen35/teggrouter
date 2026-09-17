<script lang="ts">
	import AdminSidebar from '#lib/components/layout/AdminSidebar.svelte';
	import Logo from '#lib/components/layout/Logo.svelte';
	import UserMenu from '#lib/components/layout/UserMenu.svelte';

	let { data, children } = $props();
</script>

<div class="shell">
	<aside>
		<div class="brand">
			<Logo href="/admin" />
			<span class="role">{data.role}</span>
		</div>
		<AdminSidebar role={data.role} />
	</aside>

	<div class="content">
		<header>
			<UserMenu email={data.email} staff />
		</header>
		<main>{@render children()}</main>
	</div>
</div>

<style>
	.shell {
		display: grid;
		grid-template-columns: 15rem minmax(0, 1fr);
		min-height: 100vh;
	}

	@media (max-width: 52rem) {
		.shell {
			grid-template-columns: 1fr;
		}
		aside {
			border-right: 0;
			border-bottom: 1px solid var(--line);
		}
	}

	aside {
		border-right: 1px solid var(--line);
		background: var(--surface);
	}

	.brand {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-4) var(--space-4) var(--space-2);
	}

	.role {
		font-size: var(--text-xs);
		color: var(--muted);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		padding: 0 var(--space-1);
	}

	header {
		display: flex;
		justify-content: flex-end;
		padding: var(--space-3) var(--space-5);
		border-bottom: 1px solid var(--line);
	}

	main {
		padding: var(--space-6) var(--space-5);
	}
</style>
