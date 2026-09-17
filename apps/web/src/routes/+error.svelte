<script lang="ts">
	import { page } from '$app/state';
	import Button from '#lib/components/ui/Button.svelte';
	import Logo from '#lib/components/layout/Logo.svelte';

	/** The framework's default message is a status phrase; these say what to do next. */
	const explanations: Record<number, string> = {
		404: 'That page does not exist. It may have moved, or the link may be wrong.',
		403: 'You are signed in, but this page is not available to your account.',
		500: 'Something broke on our side. Nothing you did caused it and nothing was charged.'
	};

	const explanation = $derived(
		explanations[page.status] ?? page.error?.message ?? 'Something went wrong.'
	);
</script>

<svelte:head><title>{page.status} — teggrouter</title></svelte:head>

<main>
	<div class="panel">
		<Logo />
		<p class="status">{page.status}</p>
		<h1>{page.status === 404 ? 'Page not found' : 'Something went wrong'}</h1>
		<p>{explanation}</p>
		<Button href="/">Back to the homepage</Button>
	</div>
</main>

<style>
	main {
		display: grid;
		place-items: center;
		min-height: 100vh;
		padding: var(--space-4);
	}

	.panel {
		width: min(32rem, 100%);
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-4);
	}

	.status {
		margin: 0;
		font-family: var(--font-mono);
		font-size: var(--text-sm);
		color: var(--muted);
	}

	h1 {
		font-size: var(--text-xl);
	}

	p {
		margin: 0;
		color: var(--muted);
	}
</style>
