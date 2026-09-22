/**
 * Setup guides, one per editor. Static because they change with the tools rather than with
 * our data, and a guide that ships with the code is a guide that gets reviewed.
 *
 * Codex, Cursor and Zed come first — they are the three the product is aimed at.
 */
export type Step = { title: string; body: string; snippet?: string; language?: string };

export type Integration = {
	slug: string;
	name: string;
	summary: string;
	/** Shown first in the index; the rest follow alphabetically. */
	priority: boolean;
	steps: Step[];
	verify: Step;
};

import { API_BASE_URL } from '$app/env/public';

const BASE_URL = API_BASE_URL;

export const integrations: Integration[] = [
	{
		slug: 'codex',
		name: 'Codex',
		summary: "OpenAI's CLI agent. Configured through a TOML file in your home directory.",
		priority: true,
		steps: [
			{
				title: 'Add teggrouter as a provider',
				body: 'Open ~/.codex/config.toml and declare the provider and the model you want to use through it. wire_api is set explicitly rather than left to default — Codex only falls back to Responses on its own for some setups, and this is the endpoint the API actually speaks natively.',
				language: 'toml',
				snippet: `model = "claude-opus-5"
model_provider = "teggrouter"

[model_providers.teggrouter]
name = "teggrouter"
base_url = "${BASE_URL}"
env_key = "TEGGROUTER_API_KEY"
wire_api = "responses"`
			},
			{
				title: 'Put your key in the environment',
				body: 'Codex reads the key from the variable named by env_key, so it never sits in the config file.',
				language: 'bash',
				snippet: `export TEGGROUTER_API_KEY="sk-tgr_your_key_here"`
			}
		],
		verify: {
			title: 'Check it works',
			body: 'Start Codex and ask it something small. If the key or the base URL is wrong you get an authentication error immediately rather than a silent fallback.',
			language: 'bash',
			snippet: 'codex "say hello"'
		}
	},
	{
		slug: 'cursor',
		name: 'Cursor',
		summary: 'Set an OpenAI-compatible base URL in the model settings.',
		priority: true,
		steps: [
			{
				title: 'Open the model settings',
				body: 'Cursor Settings → Models. Turn on "Override OpenAI Base URL" and paste the teggrouter endpoint.',
				snippet: BASE_URL
			},
			{
				title: 'Paste your API key',
				body: 'In the same panel, put your teggrouter key in the OpenAI API Key field and click Verify. Cursor checks it against the base URL you just set.'
			},
			{
				title: 'Add the model names',
				body: 'Add the models you want by their teggrouter slug — claude-opus-5, gpt-5-6-terra, and so on. The slug is shown on each model page.'
			}
		],
		verify: {
			title: 'Check it works',
			body: 'Open the chat panel, pick one of the models you added, and send a short message. A wrong key shows up as a verification failure in settings before you ever get that far.'
		}
	},
	{
		slug: 'zed',
		name: 'Zed',
		summary: 'Declare an OpenAI-compatible provider in settings.json.',
		priority: true,
		steps: [
			{
				title: 'Add the provider',
				body: 'Open Zed settings (cmd-, or ctrl-,) and add teggrouter under language_models.',
				language: 'json',
				snippet: `{
  "language_models": {
    "openai_compatible": {
      "teggrouter": {
        "api_url": "${BASE_URL}",
        "available_models": [
          { "name": "claude-opus-5", "max_tokens": 200000 }
        ]
      }
    }
  }
}`
			},
			{
				title: 'Add your key',
				body: 'Open the assistant panel, choose the teggrouter provider, and paste your key when Zed asks. It is stored in your system keychain rather than in settings.json.'
			}
		],
		verify: {
			title: 'Check it works',
			body: 'Open the assistant panel, select a teggrouter model from the picker, and send a message.'
		}
	},
	{
		slug: 'continue',
		name: 'Continue',
		summary: 'A VS Code and JetBrains extension configured from a YAML file.',
		priority: false,
		steps: [
			{
				title: 'Add the model',
				body: 'Edit ~/.continue/config.yaml and add teggrouter as an OpenAI-compatible provider.',
				language: 'yaml',
				snippet: `models:
  - name: Claude Opus 5
    provider: openai
    model: claude-opus-5
    apiBase: ${BASE_URL}
    apiKey: sk-tgr_your_key_here`
			}
		],
		verify: {
			title: 'Check it works',
			body: 'Reload the window, pick the model in the Continue sidebar, and send a message.'
		}
	},
	{
		slug: 'cline',
		name: 'Cline',
		summary: 'A VS Code agent configured through the extension settings panel.',
		priority: false,
		steps: [
			{
				title: 'Choose the provider',
				body: 'Open the Cline panel, go to settings, and select "OpenAI Compatible" as the API provider.'
			},
			{
				title: 'Fill in the endpoint',
				body: `Base URL: ${BASE_URL}. API key: your teggrouter key. Model ID: the slug from the model page, such as claude-opus-5.`
			}
		],
		verify: {
			title: 'Check it works',
			body: 'Give Cline a small task in a scratch file. Authentication problems surface on the first request.'
		}
	}
];

export const findIntegration = (slug: string) => integrations.find((i) => i.slug === slug);
