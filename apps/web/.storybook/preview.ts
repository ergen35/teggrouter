import type { Preview } from '@storybook/sveltekit';
import '../src/app.css';

const preview: Preview = {
	// The toolbar switch has to reach the same attribute the app uses, or it toggles nothing.
	decorators: [
		(story, context) => {
			document.documentElement.dataset.theme = context.globals.theme ?? 'light';
			return story();
		}
	],
	parameters: {
		controls: {
			matchers: {
				color: /(background|color)$/i,
				date: /Date$/i
			}
		},

		a11y: {
			// WCAG 2.2 AA is a stated target, so a violation fails the run rather than
			// showing up as a note nobody reads.
			test: 'error'
		}
	}
};

/** Both themes are shipped, so both are switchable in the workshop. */
export const globalTypes = {
	theme: {
		description: 'Colour theme',
		toolbar: {
			icon: 'circlehollow',
			items: [
				{ value: 'light', title: 'Light' },
				{ value: 'dark', title: 'Dark' }
			],
			dynamicTitle: true
		}
	}
};

export const initialGlobals = { theme: 'light' };

export default preview;
