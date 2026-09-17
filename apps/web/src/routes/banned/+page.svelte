<script lang="ts">
	import Logo from '#lib/components/layout/Logo.svelte';
</script>

<svelte:head><title>Account suspended — teggrouter</title></svelte:head>

<main>
	<div class="panel">
		<Logo />
		<h1>Your account is suspended</h1>
		<p>
			Your API keys have stopped working and the account cannot be used. If you believe this is a
			mistake, reply to the email we sent you and a person will look at it.
		</p>
		<p class="note">Any remaining credits stay on the account while it is suspended.</p>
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

	h1 {
		font-size: var(--text-xl);
	}

	p {
		margin: 0;
		color: var(--muted);
	}

	.note {
		font-size: var(--text-sm);
	}
</style>
