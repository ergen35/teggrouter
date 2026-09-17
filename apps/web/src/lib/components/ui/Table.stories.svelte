<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import Table from './Table.svelte';
	import Badge from './Badge.svelte';

	const { Story } = defineMeta({
		title: 'UI/Table',
		component: Table,
		tags: ['autodocs']
	});
</script>

<Story name="Model catalogue">
	<Table caption="Models available through the API" hideCaption>
		<thead>
			<tr>
				<th>Model</th>
				<th data-numeric>Context</th>
				<th data-numeric>Credits / 1M</th>
				<th>Status</th>
			</tr>
		</thead>
		<tbody>
			<tr>
				<td>Claude Opus 5<br /><span style="color:var(--muted)">Anthropic</span></td>
				<td data-numeric>200,000</td>
				<td data-numeric>12</td>
				<td><Badge tone="success">Available</Badge></td>
			</tr>
			<tr>
				<td>GPT-5.6 Terra<br /><span style="color:var(--muted)">OpenAI</span></td>
				<td data-numeric>400,000</td>
				<td data-numeric>8</td>
				<td><Badge tone="success">Available</Badge></td>
			</tr>
			<tr>
				<td>Gemini 3.5 Pro<br /><span style="color:var(--muted)">Google</span></td>
				<td data-numeric>1,000,000</td>
				<td data-numeric>5</td>
				<td><Badge tone="warning">Degraded</Badge></td>
			</tr>
		</tbody>
	</Table>
</Story>

<Story name="Empty">
	<Table caption="No usage recorded yet">
		<tbody>
			<tr>
				<td style="color:var(--muted)">
					No requests yet. Usage appears here once your key answers its first call.
				</td>
			</tr>
		</tbody>
	</Table>
</Story>
