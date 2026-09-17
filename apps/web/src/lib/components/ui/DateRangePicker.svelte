<script lang="ts">
	type Props = {
		/** Inclusive bounds, `YYYY-MM-DD`. */
		from: string;
		to: string;
		/** Latest selectable day; defaults to today. */
		max?: string;
		legend?: string;
	};

	let { from = $bindable(), to = $bindable(), max, legend = 'Date range' }: Props = $props();

	const today = new Date().toISOString().slice(0, 10);
	const ceiling = $derived(max ?? today);

	/*
	 * The two inputs constrain each other rather than being validated after the fact: a range
	 * that ends before it starts is simply not reachable, so there is no error to write and
	 * none to read.
	 */
</script>

<fieldset>
	<legend>{legend}</legend>
	<label>
		<span>From</span>
		<input type="date" bind:value={from} max={to < ceiling ? to : ceiling} />
	</label>
	<label>
		<span>To</span>
		<input type="date" bind:value={to} min={from} max={ceiling} />
	</label>
</fieldset>

<style>
	fieldset {
		display: flex;
		align-items: flex-end;
		gap: var(--space-3);
		border: 0;
		padding: 0;
		margin: 0;
	}

	legend {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	label {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	span {
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	input {
		height: 2.375rem;
		padding: 0 var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
	}
</style>
