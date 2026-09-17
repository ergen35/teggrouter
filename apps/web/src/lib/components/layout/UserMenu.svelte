<script lang="ts">
	import { ChevronDown } from 'lucide-svelte';
	import Popover from '../ui/Popover.svelte';
	import ThemeToggle from './ThemeToggle.svelte';

	type Props = {
		email: string;
		/** Staff only: surfaces the way into the admin area. */
		staff?: boolean;
	};

	let { email, staff = false }: Props = $props();

	let open = $state(false);

	/** The address is the identity; initials are what fits in a corner. */
	const initials = $derived(email.slice(0, 2).toUpperCase());
</script>

{#snippet trigger()}
	<span class="avatar" aria-hidden="true">{initials}</span>
	<ChevronDown size={14} aria-hidden="true" />
{/snippet}

<Popover bind:open label="Account menu" {trigger}>
	<div class="menu">
		<p class="email" title={email}>{email}</p>
		<a href="/settings" onclick={() => (open = false)}>Settings</a>
		{#if staff}
			<a href="/admin" onclick={() => (open = false)}>Admin</a>
		{/if}
		<form method="POST" action="/logout">
			<button type="submit">Sign out</button>
		</form>
		<div class="theme">
			<span>Theme</span>
			<ThemeToggle />
		</div>
	</div>
</Popover>

<style>
	.avatar {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.75rem;
		height: 1.75rem;
		border-radius: var(--radius-sm);
		background: var(--surface);
		border: 1px solid var(--line);
		font-size: var(--text-xs);
		font-weight: 500;
	}

	.menu {
		display: flex;
		flex-direction: column;
		min-width: 13rem;
	}

	.email {
		margin: 0;
		padding: var(--space-2);
		color: var(--muted);
		font-size: var(--text-xs);
		overflow: hidden;
		text-overflow: ellipsis;
		border-bottom: 1px solid var(--line);
		margin-bottom: var(--space-1);
	}

	.menu a,
	.menu button {
		display: block;
		width: 100%;
		text-align: left;
		padding: var(--space-2);
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--text);
		font-size: var(--text-sm);
		text-decoration: none;
		cursor: pointer;
	}

	.menu a:hover,
	.menu button:hover {
		background: var(--surface);
	}

	.theme {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		margin-top: var(--space-1);
		padding: var(--space-2);
		border-top: 1px solid var(--line);
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
