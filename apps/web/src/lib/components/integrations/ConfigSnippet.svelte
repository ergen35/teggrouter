<script lang="ts">
	import { Check, Copy } from 'lucide-svelte';

	type Props = { code: string; language?: string; label?: string };

	let { code, language, label = 'Copy to clipboard' }: Props = $props();

	let copied = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function copy() {
		try {
			await navigator.clipboard.writeText(code);
			copied = true;
			clearTimeout(timer);
			timer = setTimeout(() => (copied = false), 2000);
		} catch {
			// Clipboard access is denied in some contexts; the code is still selectable.
			copied = false;
		}
	}
</script>

<div class="snippet">
	{#if language}<span class="lang">{language}</span>{/if}
	<button type="button" onclick={copy} aria-label={copied ? 'Copied' : label}>
		{#if copied}
			<Check size={13} aria-hidden="true" /> Copied
		{:else}
			<Copy size={13} aria-hidden="true" /> Copy
		{/if}
	</button>
	<pre><code>{code}</code></pre>
</div>

<style>
	.snippet {
		position: relative;
		margin: var(--space-3) 0 var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: var(--surface);
		overflow: hidden;
	}

	.lang {
		position: absolute;
		top: var(--space-2);
		left: var(--space-3);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	button {
		position: absolute;
		top: var(--space-2);
		right: var(--space-2);
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		padding: var(--space-1) var(--space-2);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--muted);
		font-size: var(--text-xs);
		cursor: pointer;
	}

	button:hover {
		color: var(--text);
		border-color: var(--line-strong);
	}

	pre {
		margin: 0;
		padding: var(--space-6) var(--space-4) var(--space-4);
		overflow-x: auto;
		font-size: var(--text-sm);
		line-height: 1.6;
	}

	code {
		font-family: var(--font-mono);
	}
</style>
