<script lang="ts">
	import ConfigSnippet from '#lib/components/integrations/ConfigSnippet.svelte';

	type Props = { secret: string; name: string };

	let { secret, name }: Props = $props();
</script>

<!--
	The accent is spent here rather than on decoration: this panel appears once per key, and
	the value inside it cannot be recovered. `role="status"` because it arrives after a
	submission — a screen reader that misses it misses the key itself.
-->
<section role="status">
	<h2>Copy “{name}” now</h2>
	<p>
		This is the only time the key is shown. We store its first few characters so you can tell your
		keys apart, and nothing else — if you lose it, revoke it and create another.
	</p>
	<ConfigSnippet code={secret} label="Copy API key" />
</section>

<style>
	section {
		max-width: var(--measure);
		margin-bottom: var(--space-6);
		padding: var(--space-4) var(--space-5) var(--space-2);
		border: 1px solid var(--accent);
		border-radius: var(--radius-md);
		background: color-mix(in oklch, var(--accent) 6%, var(--bg));
	}

	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-2);
	}

	p {
		color: var(--muted);
		font-size: var(--text-sm);
		margin-bottom: 0;
	}
</style>
