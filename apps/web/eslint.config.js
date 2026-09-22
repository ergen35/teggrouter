// For more info, see https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import storybook from 'eslint-plugin-storybook';

import prettier from 'eslint-config-prettier';
import path from 'node:path';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

export default defineConfig(
	includeIgnoreFile(gitignorePath),
	js.configs.recommended,
	ts.configs.recommended,
	svelte.configs.recommended,
	prettier,
	svelte.configs.prettier,
	...storybook.configs['flat/recommended'],
	{
		languageOptions: { globals: { ...globals.browser, ...globals.node } },
		rules: {
			// typescript-eslint strongly recommend that you do not use the no-undef lint rule on TypeScript projects.
			// see: https://typescript-eslint.io/troubleshooting/faqs/eslint/#i-get-errors-from-the-no-undef-rule-about-global-variables-not-being-defined-even-though-there-are-no-typescript-errors
			'no-undef': 'off'
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				projectService: true,
				extraFileExtensions: ['.svelte'],
				parser: ts.parser
			}
		}
	},
	{
		rules: {
			// `packages/db` keeps its own node_modules, so a `drizzle-orm` imported here is a
			// second copy whose types reject columns defined there. The package re-exports
			// everything needed; importing from it keeps one copy in play.
			'no-restricted-imports': [
				'error',
				{
					paths: [
						{
							name: 'drizzle-orm',
							message:
								"Import operators from '@teggrouter/db' instead — two copies of drizzle-orm exist and their types are not interchangeable."
						}
					],
					patterns: [
						{
							group: ['drizzle-orm/*'],
							message:
								"Import from '@teggrouter/db' instead — two copies of drizzle-orm exist and their types are not interchangeable."
						},
						{
							group: ['@teggrouter/shared/email', '@teggrouter/shared/telegram'],
							message:
								'These drivers import node:fs. Use them from server code only — the root of @teggrouter/shared is the browser-safe entry point.'
						}
					]
				}
			]
		}
	},
	{
		// Server code is where those drivers belong, so the guard above is lifted here. It only
		// exists because a browser import of node:fs fails at build time, not while you write it.
		files: [
			'src/lib/server/**',
			'src/hooks.server.ts',
			'src/**/*.server.ts',
			'src/**/*.remote.ts',
			'scripts/**',
			'e2e/**'
		],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					paths: [
						{
							name: 'drizzle-orm',
							message:
								"Import operators from '@teggrouter/db' instead — two copies of drizzle-orm exist and their types are not interchangeable."
						}
					],
					patterns: [
						{
							group: ['drizzle-orm/*'],
							message:
								"Import from '@teggrouter/db' instead — two copies of drizzle-orm exist and their types are not interchangeable."
						}
					]
				}
			]
		}
	}
);
