<script lang="ts">
	import {
		BarChart3,
		CreditCard,
		LifeBuoy,
		Megaphone,
		Package,
		Percent,
		Radio,
		Settings,
		UserCog,
		Users
	} from 'lucide-svelte';
	import { page } from '$app/state';

	type Props = { role: 'admin' | 'moderator' };

	let { role }: Props = $props();

	/**
	 * Entries a moderator may not reach are not rendered at all. Showing a disabled row
	 * would advertise a capability they will never have and invite a support ticket about it.
	 */
	const items = [
		{ href: '/admin', label: 'Overview', icon: BarChart3, exact: true, admin: false },
		{ href: '/admin/support', label: 'Support', icon: LifeBuoy, exact: false, admin: false },
		{ href: '/admin/models', label: 'Models', icon: Package, exact: false, admin: false },
		{ href: '/admin/users', label: 'Users', icon: Users, exact: false, admin: true },
		{ href: '/admin/staff', label: 'Staff', icon: UserCog, exact: false, admin: true },
		{ href: '/admin/payments', label: 'Payments', icon: CreditCard, exact: false, admin: true },
		{ href: '/admin/stats', label: 'Stats', icon: BarChart3, exact: false, admin: true },
		{
			href: '/admin/announcements',
			label: 'Announcements',
			icon: Megaphone,
			exact: false,
			admin: true
		},
		{
			href: '/admin/system-messages',
			label: 'System messages',
			icon: Radio,
			exact: false,
			admin: true
		},
		{ href: '/admin/billing', label: 'Billing', icon: Percent, exact: false, admin: true },
		{
			href: '/admin/settings/security',
			label: 'Security',
			icon: Settings,
			exact: false,
			admin: false
		}
	];

	const visible = $derived(items.filter((item) => !item.admin || role === 'admin'));
</script>

<nav aria-label="Admin sections">
	{#each visible as item (item.href)}
		{@const current = item.exact
			? page.url.pathname === item.href
			: page.url.pathname.startsWith(item.href)}
		<a href={item.href} aria-current={current ? 'page' : undefined}>
			<item.icon size={15} aria-hidden="true" />
			{item.label}
		</a>
	{/each}
</nav>

<style>
	nav {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: var(--space-3);
	}

	a {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-sm);
		color: var(--muted);
		font-size: var(--text-sm);
		text-decoration: none;
		transition:
			background-color var(--duration) var(--ease),
			color var(--duration) var(--ease);
	}

	a:hover {
		color: var(--text);
		background: var(--surface);
	}

	a[aria-current='page'] {
		color: var(--text);
		background: var(--surface);
		font-weight: 500;
	}
</style>
