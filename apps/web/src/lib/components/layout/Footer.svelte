<script lang="ts">
	import Logo from './Logo.svelte';
	import ThemeToggle from './ThemeToggle.svelte';
</script>

<footer>
	<div class="inner">
		<div class="brand">
			<Logo />
			<p>An OpenAI-compatible API for Claude, GPT and other models.</p>
		</div>

		<nav aria-label="Product">
			<h2>Product</h2>
			<a href="/models">Models</a>
			<a href="/pricing">Pricing</a>
			<a href="/docs/integrations">Integrations</a>
			<a href="/faq">FAQ</a>
		</nav>

		<nav aria-label="Legal">
			<h2>Legal</h2>
			<a href="/terms">Terms</a>
			<a href="/privacy">Privacy</a>
			<a href="/fair-use-policy">Fair use</a>
			<!-- Refunds sit in the footer too, but the buy flow states it at the decision. -->
			<a href="/refund-policy">Refund policy</a>
		</nav>

		<div class="theme">
			<ThemeToggle />
		</div>
	</div>
</footer>

<style>
	footer {
		border-top: 1px solid var(--line);
		margin-top: var(--space-9);
		padding: var(--space-7) var(--space-4) var(--space-6);
	}

	.inner {
		max-width: var(--page-max);
		margin: 0 auto;
		display: grid;
		gap: var(--space-6);
		grid-template-columns: minmax(0, 2fr) repeat(2, minmax(0, 1fr)) auto;
		align-items: start;
	}

	@media (max-width: 52rem) {
		.inner {
			grid-template-columns: 1fr 1fr;
		}
	}

	.brand p {
		margin: var(--space-2) 0 0;
		color: var(--muted);
		font-size: var(--text-sm);
		max-width: 28ch;
	}

	nav {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	h2 {
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
		margin-bottom: var(--space-1);
	}

	nav a {
		color: var(--text);
		font-size: var(--text-sm);
		text-decoration: none;
	}

	nav a:hover {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}

	.theme {
		justify-self: end;
	}
</style>
