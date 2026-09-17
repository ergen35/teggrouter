<script lang="ts">
	type Props = {
		/** Renders a plain span instead of a link — for the one place the logo is already home. */
		href?: string | null;
	};

	let { href = '/' }: Props = $props();
</script>

<!--
	A typographic logotype: the name set in the product's own face, not a drawn mark. The
	name is always lowercase and one word.
-->
{#if href}
	<a class="logo" {href}>teggrouter</a>
{:else}
	<span class="logo">teggrouter</span>
{/if}

<style>
	.logo {
		font-size: var(--text-md);
		font-weight: 600;
		letter-spacing: -0.035em;
		color: var(--text);
		text-decoration: none;
		white-space: nowrap;
	}

	a.logo:hover {
		text-decoration: underline;
		text-decoration-color: var(--line-strong);
		text-underline-offset: 0.25em;
	}
</style>
