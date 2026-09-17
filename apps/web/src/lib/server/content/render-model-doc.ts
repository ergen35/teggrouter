import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeStringify from 'rehype-stringify';

/**
 * Renders `model_docs.content_md` to HTML.
 *
 * Not mdsvex. Its `compile()` does emit HTML for plain markdown, but it passes raw HTML
 * through untouched — verified: `<script>`, `onerror` and `javascript:` all survive. Since
 * the result is injected with `{@html}`, that would turn the model-doc editor into stored
 * XSS against every visitor of the public catalogue.
 *
 * remark → rehype with `rehype-sanitize` is the pipeline §3 names as the alternative, and
 * the sanitiser is the whole point of choosing it.
 */
const schema: typeof defaultSchema = {
	...defaultSchema,
	attributes: {
		...defaultSchema.attributes,
		// Model docs link to provider documentation; nothing here needs a target or a rel
		// beyond what we add ourselves.
		a: ['href', 'title'],
		code: [['className', /^language-./]]
	},
	// `defaultSchema` already drops script, style and event handlers, and restricts href
	// protocols. Narrowing the tag list keeps an editor from laying out the page.
	tagNames: [
		'p',
		'h2',
		'h3',
		'h4',
		'ul',
		'ol',
		'li',
		'strong',
		'em',
		'code',
		'pre',
		'blockquote',
		'a',
		'hr',
		'br',
		'table',
		'thead',
		'tbody',
		'tr',
		'th',
		'td'
	]
};

const processor = unified()
	.use(remarkParse)
	.use(remarkGfm)
	.use(remarkRehype)
	.use(rehypeSanitize, schema)
	.use(rehypeStringify);

export async function renderModelDoc(markdown: string): Promise<string> {
	const file = await processor.process(markdown);
	return String(file);
}
