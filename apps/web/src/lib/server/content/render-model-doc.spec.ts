import { describe, expect, it } from 'vitest';
import { renderModelDoc } from './render-model-doc';

describe('renderModelDoc', () => {
	it('renders the markdown a model doc actually contains', async () => {
		const html = await renderModelDoc('## Overview\n\nSet the model to `claude-opus-5`.\n');
		expect(html).toContain('<h2>Overview</h2>');
		expect(html).toContain('<code>claude-opus-5</code>');
	});

	it('strips anything executable', async () => {
		// The editor is admin-only, but the output is injected with {@html} on a public page:
		// a single compromised or careless staff account would otherwise reach every visitor.
		const html = await renderModelDoc(
			[
				'<script>alert(1)</scr' + 'ipt>',
				'<img src=x onerror="alert(2)">',
				'[x](javascript:alert(3))'
			].join('\n\n')
		);
		expect(html).not.toMatch(/<script/i);
		expect(html).not.toMatch(/onerror/i);
		expect(html).not.toMatch(/javascript:/i);
	});

	it('refuses layout tags an editor has no business emitting', async () => {
		const html = await renderModelDoc('<div class="takeover"><h1>Hijacked</h1></div>');
		expect(html).not.toContain('<div');
		expect(html).not.toContain('<h1');
	});
});
