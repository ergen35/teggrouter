import { mdsvex } from 'mdsvex';
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { searchForWorkspaceRoot } from 'vite';
import path from 'node:path';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import evlog from 'evlog/vite';
// `import.meta.dirname` rather than `__dirname`: Vite 8 warns that the CJS global is
// unsupported by the native config loader that becomes the default in a future major.
const dirname = import.meta.dirname;

// More info at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon
export default defineConfig({
	plugins: [
		// Auto-initializes the logger at compile time (no `initLogger()` call — Kit runs under
		// Vite, unlike the ingestion service, which is Bun-only and calls it directly), and
		// strips `log.debug()` calls from the production build. `sourceLocation: 'dev'` injects
		// `file:line` into object-form log calls in development only, where a human is reading
		// the terminal; a production wide event is read by its fields, not by hunting a line.
		evlog({ service: 'web', sourceLocation: 'dev' }),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
				// Remote functions are awaited directly in markup; that needs the async compiler,
				// which is a separate opt-in from `experimental.remoteFunctions` below.
				experimental: { async: true }
			},
			adapter: adapter(),
			preprocess: [
				mdsvex({
					extensions: ['.svx', '.md']
				})
			],
			extensions: ['.svelte', '.svx', '.md'],
			experimental: {
				remoteFunctions: true
			}
		})
	],
	ssr: {
		// Keep the shared package bundled rather than externalised. Vite infers this today
		// because Bun links `file:` dependencies as symlinks pointing outside node_modules,
		// but that inference stops holding once Bun switches the `file:` backend to copies
		// (oven-sh/bun#40628), and the server would then try to import raw TypeScript.
		//
		// `evlog` for a different reason, measured: the `evlog/vite` plugin's auto-init works
		// by injecting config through Vite's `define` hook into evlog's own module — a build-
		// time source transform, which only ever runs on code Vite actually processes. Left
		// externalised (the SSR default for a `node_modules` package), the built server just
		// requires evlog straight from `node_modules` at runtime, the transform never having
		// touched it — confirmed live: every wide event read back `service: "app"`, evlog's
		// hardcoded default, not `"web"`.
		noExternal: ['@teggrouter/db', '@teggrouter/shared', 'evlog']
	},
	server: {
		fs: {
			allow: [
				searchForWorkspaceRoot(process.cwd()),
				path.resolve(dirname, '../../packages/db'),
				path.resolve(dirname, '../../packages/shared')
			]
		}
	},
	test: {
		expect: {
			requireAssertions: true
		},
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [
							{
								browser: 'chromium',
								headless: true
							}
						]
					},
					include: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					exclude: ['src/lib/server/**']
				}
			},
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					// `e2e/` holds test infrastructure — the TOTP generator the admin suite depends on
					// — and infrastructure that nothing checks is infrastructure that quietly rots.
					include: ['src/**/*.{test,spec}.{js,ts}', 'e2e/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			},
			{
				extends: true,
				plugins: [
					// The plugin will run tests for the stories defined in your Storybook config
					// See options at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon#storybooktest
					storybookTest({
						configDir: path.join(dirname, '.storybook')
					})
				],
				test: {
					name: 'storybook',
					browser: {
						enabled: true,
						headless: true,
						provider: playwright({}),
						instances: [
							{
								browser: 'chromium'
							}
						]
					}
				}
			}
		]
	}
});
