<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import Tabs from './Tabs.svelte';

	const { Story } = defineMeta({
		title: 'UI/Tabs',
		component: Tabs,
		tags: ['autodocs']
	});
</script>

{#snippet pricing()}
	<p>
		12 credits per million input tokens, 60 per million output. Billed on what the provider reports.
	</p>
{/snippet}

{#snippet uptime()}
	<p>Availability is sampled every five minutes. No history yet for this model.</p>
{/snippet}

{#snippet performance()}
	<p>Median latency and time to first token appear once the model has served requests.</p>
{/snippet}

{#snippet integration()}
	<p>
		Set your editor's base URL to <code>https://api.teggrouter.com/v1</code> and the model to
		<code>claude-opus-5</code>.
	</p>
{/snippet}

<Story name="Model detail">
	<Tabs
		name="model"
		items={[
			{ id: 'pricing', label: 'Pricing', content: pricing },
			{ id: 'uptime', label: 'Uptime', content: uptime },
			{ id: 'performance', label: 'Performance', content: performance },
			{ id: 'integration', label: 'Integration', content: integration }
		]}
	/>
</Story>
