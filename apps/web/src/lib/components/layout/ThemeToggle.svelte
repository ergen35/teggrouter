<script lang="ts">
	import { Monitor, Moon, Sun } from 'lucide-svelte';

	type Choice = 'system' | 'light' | 'dark';

	// Mirrors what the inline script in app.html already applied before first paint.
	let choice = $state<Choice>('system');

	$effect(() => {
		try {
			const stored = localStorage.getItem('theme');
			if (stored === 'light' || stored === 'dark') choice = stored;
		} catch {
			/* blocked storage — the system preference stands */
		}
	});

	function set(next: Choice) {
		choice = next;
		try {
			if (next === 'system') {
				localStorage.removeItem('theme');
				delete document.documentElement.dataset.theme;
			} else {
				localStorage.setItem('theme', next);
				document.documentElement.dataset.theme = next;
			}
		} catch {
			/* the attribute still applies for this session */
		}
	}

	const options = [
		{ value: 'system' as const, label: 'System theme', icon: Monitor },
		{ value: 'light' as const, label: 'Light theme', icon: Sun },
		{ value: 'dark' as const, label: 'Dark theme', icon: Moon }
	];
</script>

<div class="toggle" role="group" aria-label="Colour theme">
	{#each options as option (option.value)}
		<button
			type="button"
			aria-label={option.label}
			aria-pressed={choice === option.value}
			onclick={() => set(option.value)}
		>
			<option.icon size={14} aria-hidden="true" />
		</button>
	{/each}
</div>

<style>
	.toggle {
		display: inline-flex;
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		overflow: hidden;
	}

	button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.75rem;
		height: 1.625rem;
		background: none;
		border: 0;
		color: var(--muted);
		cursor: pointer;
		transition:
			background-color var(--duration) var(--ease),
			color var(--duration) var(--ease);
	}

	button + button {
		border-left: 1px solid var(--line);
	}

	button:hover {
		color: var(--text);
	}

	button[aria-pressed='true'] {
		background: var(--surface);
		color: var(--text);
	}
</style>
