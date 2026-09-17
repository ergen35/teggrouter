<script lang="ts">
	import { AlertTriangle, Info, OctagonAlert } from 'lucide-svelte';
	import Button from '#lib/components/ui/Button.svelte';

	/*
	 * A raw <dialog> rather than `ui/Dialog.svelte`, for two reasons and not for taste.
	 *
	 * Dialog hard-codes `id="dialog-title"` on its heading. This component is mounted from the
	 * ROOT layout, so it is on the page at the same time as every page-level Dialog in the app —
	 * api-keys, settings, the admin ticket thread — and two elements would share that id, with
	 * `aria-labelledby` resolving to whichever came first. The heading id here is built from the
	 * message id instead, so it is unique by construction.
	 *
	 * Dialog's own doc comment reserves it for "work that genuinely needs protected focus — a
	 * destructive confirmation, an enrolment flow". A promotional message is the opposite of that.
	 */

	type Props = {
		/** The row id. Both the heading id and the seen-once key are built from it. */
		id: string;
		variant?: 'info' | 'warning' | 'critical';
		title: string;
		body?: string | null;
	};

	let { id, variant = 'info', title, body = null }: Props = $props();

	const icons = { info: Info, warning: AlertTriangle, critical: OctagonAlert };
	const Icon = $derived(icons[variant]);

	/** The same three words the banner and the admin screen use. */
	const LABELS = { info: 'Info', warning: 'Warning', critical: 'Critical' };

	/** Long enough that the popup lands on a page the visitor has already started reading,
	 *  rather than on a first paint. Raise this together with the wait in
	 *  `(marketing)/system-messages.e2e.ts`, which has no event to wait on and outlasts it. */
	const POPUP_DELAY_MS = 1500;

	const storageKey = $derived(`teggrouter:system-popup-seen:${id}`);
	const titleId = $derived(`promo-title-${id}`);

	/*
	 * No mirrored `open` boolean. Nothing outside this component controls the dialog,
	 * `showModal()` is the only opener and `close()` and Escape are the only closers, so a
	 * second copy of that state could only ever disagree with the element.
	 */
	let node: HTMLDialogElement | null = $state(null);

	$effect(() => {
		const key = storageKey;

		try {
			if (localStorage.getItem(key) === '1') return;
		} catch {
			/*
			 * Blocked site data. Falling through shows the popup, which is the right failure: it
			 * opens once per full page load instead of never. The component is mounted by the root
			 * layout, so a client-side navigation does not re-run this.
			 */
		}

		const timer = setTimeout(() => {
			// Recorded before it opens, not after it closes: a visitor who navigates away mid-popup
			// has been shown it, and a write that throws must not stop it from opening.
			try {
				localStorage.setItem(key, '1');
			} catch {
				/* nothing to do */
			}

			// `showModal()` on an already-open dialog throws InvalidStateError.
			if (node && !node.open) node.showModal();
		}, POPUP_DELAY_MS);

		return () => clearTimeout(timer);
	});
</script>

<!--
	`showModal()` is what supplies Escape, the inert background and the focus ring; toggling the
	`open` attribute would give a dialog that looks right and behaves like a div. Two ways out,
	neither needing a mouse: Escape, and Close — which `showModal()` focuses on open, being the
	first focusable child.
-->
<dialog bind:this={node} aria-labelledby={titleId} data-promo-popup class={variant}>
	<p class="tag">
		<span class="mark"><Icon size={16} aria-hidden="true" /></span>{LABELS[variant]}
	</p>
	<h2 id={titleId}>{title}</h2>
	{#if body}<p class="body">{body}</p>{/if}
	<!--
		No link and no second action. `system_messages` carries kind, variant, title, body and the
		two window columns — there is no URL on the row, and a destination is not something this
		component may invent.
	-->
	<div class="actions">
		<Button variant="primary" type="button" onclick={() => node?.close()}>Close</Button>
	</div>
</dialog>

<style>
	/* Geometry mirrors `ui/Dialog.svelte` so the two read as the same product. */
	dialog {
		width: min(32rem, calc(100vw - 2rem));
		padding: var(--space-5);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: var(--surface-raised);
		color: var(--text);
		box-shadow: var(--shadow-layer);
	}

	dialog::backdrop {
		/* Tinted from the page's own ink rather than neutral black. */
		background: oklch(0.24 0.015 255 / 0.4);
	}

	.tag {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0 0 var(--space-2);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	.mark {
		display: inline-flex;
	}

	h2 {
		font-size: var(--text-lg);
		margin: 0 0 var(--space-3);
	}

	.body {
		color: var(--muted);
		margin: 0;
	}

	.actions {
		display: flex;
		justify-content: flex-end;
		margin-top: var(--space-5);
	}

	.info .mark,
	.info .tag {
		color: var(--accent);
	}

	.warning .mark,
	.warning .tag {
		color: var(--warning);
	}

	.critical .mark,
	.critical .tag {
		color: var(--danger);
	}
</style>
