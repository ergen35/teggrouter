<script lang="ts">
	import DateRangePicker from '#lib/components/ui/DateRangePicker.svelte';

	type Props = {
		from: string;
		to: string;
		model: string;
		/** `{ value, label }` for every model this account has actually called. */
		options: { value: string; label: string }[];
	};

	let { from = $bindable(), to = $bindable(), model = $bindable(), options }: Props = $props();

	const PRESETS = [7, 30, 90] as const;

	function lastDays(days: number) {
		const end = new Date();
		const start = new Date(end.getTime() - (days - 1) * 86_400_000);
		from = start.toISOString().slice(0, 10);
		to = end.toISOString().slice(0, 10);
	}

	/** Which preset, if any, the current range happens to match — so the bar reflects the state. */
	const activePreset = $derived.by(() => {
		const today = new Date().toISOString().slice(0, 10);
		if (to !== today) return null;
		const span = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
		return PRESETS.find((days) => days === span) ?? null;
	});
</script>

<div class="bar">
	<div class="presets" role="group" aria-label="Quick ranges">
		{#each PRESETS as days (days)}
			<button
				type="button"
				class:active={activePreset === days}
				aria-pressed={activePreset === days}
				onclick={() => lastDays(days)}
			>
				{days} days
			</button>
		{/each}
	</div>

	<DateRangePicker bind:from bind:to legend="Usage date range" />

	<label class="model">
		<span>Model</span>
		<select bind:value={model}>
			<option value="">All models</option>
			{#each options as option (option.value)}
				<option value={option.value}>{option.label}</option>
			{/each}
		</select>
	</label>
</div>

<style>
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-4);
		padding-bottom: var(--space-5);
		margin-bottom: var(--space-5);
		border-bottom: 1px solid var(--line);
	}

	.presets {
		display: flex;
		/* One shared hairline between segments rather than two abutting borders. */
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		overflow: hidden;
	}

	.presets button {
		height: 2.375rem;
		padding: 0 var(--space-3);
		border: 0;
		border-left: 1px solid var(--line);
		background: var(--bg);
		color: var(--muted);
		font: inherit;
		font-size: var(--text-sm);
		cursor: pointer;
	}

	.presets button:first-child {
		border-left: 0;
	}

	.presets button:hover {
		background: var(--surface);
		color: var(--text);
	}

	.presets button.active {
		background: var(--surface);
		color: var(--text);
		font-weight: 500;
		box-shadow: inset 0 -2px 0 var(--accent);
	}

	.model {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.model span {
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	select {
		height: 2.375rem;
		padding: 0 var(--space-2);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: var(--text-sm);
		max-width: 16rem;
	}
</style>
