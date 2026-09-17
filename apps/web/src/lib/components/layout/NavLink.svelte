<script lang="ts">
	import { page } from '$app/state';
	import type { Snippet } from 'svelte';

	type Props = { href: string; exact?: boolean; children: Snippet };

	let { href, exact = false, children }: Props = $props();

	const current = $derived(exact ? page.url.pathname === href : page.url.pathname.startsWith(href));
</script>

<!-- `aria-current` carries the state; the underline is the visual echo of it, not the source. -->
<a {href} aria-current={current ? 'page' : undefined}>{@render children()}</a>

<style>
	a {
		display: inline-block;
		padding: var(--space-2) 0;
		color: var(--muted);
		font-size: var(--text-base);
		text-decoration: none;
		border-bottom: 2px solid transparent;
		transition: color var(--duration) var(--ease);
	}

	a:hover {
		color: var(--text);
	}

	a[aria-current='page'] {
		color: var(--text);
		border-bottom-color: var(--text);
	}
</style>
