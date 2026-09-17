<script lang="ts">
	import { AlertTriangle, Info, OctagonAlert } from 'lucide-svelte';
	import Button from '#lib/components/ui/Button.svelte';

	type Props = {
		/** The row id. The dismissal key is built from it, so a message published tomorrow is not
		 *  already dismissed by a click on the one it replaced. */
		id: string;
		variant?: 'info' | 'warning' | 'critical';
		title: string;
		body?: string | null;
	};

	let { id, variant = 'info', title, body = null }: Props = $props();

	const icons = { info: Info, warning: AlertTriangle, critical: OctagonAlert };
	const Icon = $derived(icons[variant]);

	/**
	 * The three words the admin screen prints in its Tone column, so a staff member reading the
	 * public site sees the word they picked. Stated as a word rather than left to the hue and an
	 * `aria-hidden` icon: colour is not allowed to be the only signal.
	 */
	const LABELS = { info: 'Info', warning: 'Warning', critical: 'Critical' };

	const storageKey = $derived(`teggrouter:system-banner-dismissed:${id}`);

	let dismissed = $state(false);

	/*
	 * Read after mount, never during SSR: the banner has to be in the server HTML
	 * unconditionally, so a visitor who dismissed it earlier in this session sees it for one
	 * frame and then it goes. That flicker is the price of the banner being in the document for
	 * a crawler and for someone with JavaScript off, and a critical notice is exactly the case
	 * where that trade is right. Do not move this read into the render path to smooth it — that
	 * loses SSR, which is the whole point of the component.
	 */
	$effect(() => {
		try {
			/*
			 * The whole boolean, not `if (…) dismissed = true`. The root layout mounts this inside a
			 * plain `{#if}` with no `key`, so a banner that replaces another reuses this instance and
			 * only the `id` prop changes; a one-way latch would hand the incoming message the previous
			 * one's dismissal and hide it for the rest of the session. Assigning cannot undo a
			 * `dismiss()` click on the message now showing, because the effect re-runs only when
			 * `storageKey` — that is, the id — changes.
			 */
			dismissed = sessionStorage.getItem(storageKey) === '1';
		} catch {
			/* private mode, blocked site data — the banner simply stays */
		}
	});

	function dismiss() {
		// Set before the write, so a throwing `setItem` still hides the banner.
		dismissed = true;

		try {
			sessionStorage.setItem(storageKey, '1');
		} catch {
			/* the dismissal holds for this page only; nothing else to do */
		}
	}
</script>

<!-- Global and visible without an account: maintenance, provider outage, planned downtime. -->
{#if !dismissed}
	<div
		class="banner {variant}"
		role={variant === 'critical' ? 'alert' : 'status'}
		data-system-banner
	>
		<div class="inner">
			<span class="mark"><Icon size={16} aria-hidden="true" /></span>
			<p>
				<span class="label">{LABELS[variant]}</span>
				<strong>{title}</strong>{#if body}&nbsp;{body}{/if}
			</p>
			<!--
				The word, not an X: `Button` already carries the coarse-pointer minimum and a text
				control needs no `aria-label` to be understood. `type="button"` is explicit so it
				can never submit a form this banner happens to sit inside. Critical is dismissible
				too — dismissal is per-session and per-id, so the message returns on the next
				visit, and a notice a person cannot move aside sits on top of what they came for.
			-->
			<Button variant="ghost" size="sm" type="button" onclick={dismiss}>Dismiss</Button>
		</div>
	</div>
{/if}

<style>
	.banner {
		border-bottom: 1px solid var(--line);
		font-size: var(--text-sm);
		/*
		 * Body text stays `--text` in every variant. Coloured prose at this size is the contrast
		 * risk in both themes; the tint lives on the icon, the label and the rule instead, which
		 * is what makes the label word — not the hue — the thing that tells you which variant
		 * this is.
		 */
		color: var(--text);
	}

	/* Same measurements as `Navbar`'s own `.inner`, so the banner lines up with the header. */
	.inner {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		max-width: var(--page-max);
		margin: 0 auto;
		padding: var(--space-3) var(--space-4);
	}

	.inner p {
		flex: 1;
		margin: 0;
		max-width: none;
	}

	/* The icon is wrapped so the variant colour can be set here and inherited through
	   `currentColor`, rather than reaching into another component with `:global(svg)`. */
	.mark {
		display: inline-flex;
		padding-top: 0.15rem;
	}

	.label {
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	.info {
		background: var(--accent-quiet);
		border-bottom-color: color-mix(in oklch, var(--accent) 40%, var(--line));
	}
	.info .mark,
	.info .label {
		color: var(--accent);
	}

	/* `--warning` has no `-quiet` twin, hence the mix against `--surface` — the technique this
	   file already used for its borders, and both inputs resolve in both themes. */
	.warning {
		background: color-mix(in oklch, var(--warning) 14%, var(--surface));
		border-bottom-color: color-mix(in oklch, var(--warning) 40%, var(--line));
	}
	.warning .mark,
	.warning .label {
		color: var(--warning);
	}

	.critical {
		background: var(--danger-quiet);
		border-bottom-color: color-mix(in oklch, var(--danger) 40%, var(--line));
	}
	.critical .mark,
	.critical .label {
		color: var(--danger);
	}
</style>
