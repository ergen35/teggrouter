<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import Toast from '#lib/components/ui/Toast.svelte';
	import SystemBanner from '#lib/components/layout/SystemBanner.svelte';
	import PromoPopup from '#lib/components/layout/PromoPopup.svelte';
	import { getLiveSystemMessages } from '#lib/remote/system-messages.remote';

	let { children } = $props();

	/*
	 * Awaited here, with no `<svelte:boundary>` anywhere above it. A boundary with a `pending`
	 * snippet is what the server renders, so the banner would reach a crawler — and anyone with
	 * JavaScript off — as a skeleton and appear only after hydration. A banner that is not in the
	 * HTML is not a banner, and `critical` is precisely the case that makes that matter. Same
	 * reasoning as `(marketing)/models/[slug]/+page.svelte`.
	 *
	 * The cost is two indexed SELECTs — one per kind, issued together — in front of the first
	 * byte of every page in all three zones. The query catches its own failures for that reason.
	 */
	const live = $derived(await getLiveSystemMessages());

	const isAdminZone = $derived(
		page.url.pathname === '/admin' || page.url.pathname.startsWith('/admin/')
	);

	/*
	 * `route.id` carries the group — `/(auth)/login`, `/(marketing)/pricing` — where `pathname`
	 * does not. `(auth)` has no layout of its own, so sign-in, sign-up, password recovery and
	 * e-mail verification all render straight through this root layout, with nothing in their URL
	 * that tells them apart from a marketing page. Matching the group also covers a credential
	 * route added later without anyone having to remember this file. Null on an error page, where
	 * there is no form to interrupt.
	 */
	const isCredentialZone = $derived(page.route.id?.startsWith('/(auth)') ?? false);

	/*
	 * Where a promotional modal is not allowed to open. All four are about interruption, not
	 * about who is allowed to see the message.
	 *
	 * Admin: staff are working, not being marketed to, and a modal over the support queue
	 * interrupts someone mid-reply. The banner still shows there — a critical message is exactly
	 * the thing staff need to see.
	 *
	 * Credential forms: `showModal()` moves focus into the dialog and makes the rest of the
	 * document inert, and it fires a second and a half after load. Someone who lands on `/login`
	 * and starts typing their address has the field taken away mid-word, and the rest of what
	 * they type goes to the dialog. The same on the password-reset form.
	 *
	 * `/banned`: the page tells a person their account is suspended and their keys have stopped
	 * working. A promotion on top of that is the site not reading the room.
	 *
	 * Critical banner live: a promotional modal in front of an outage notice is the site
	 * interrupting a person who is already being told something worse.
	 */
	const interrupts = $derived(isAdminZone || isCredentialZone || page.url.pathname === '/banned');

	const popup = $derived(interrupts || live.banner?.variant === 'critical' ? null : live.popup);
</script>

<svelte:head>
	<link rel="icon" href="/favicon.svg" />
</svelte:head>

<!--
	First in the layout, so it sits above `Navbar` in marketing, above `AppNav` in the app and
	above the admin shell. None of the three is `position: sticky`, so document flow is enough
	and nothing needs a z-index. When nothing is live, nothing renders — no placeholder and no
	reserved height, so the page below does not move.
-->
{#if live.banner}
	<SystemBanner
		id={live.banner.id}
		variant={live.banner.variant}
		title={live.banner.title}
		body={live.banner.body}
	/>
{/if}

{@render children()}

<!-- Late in the DOM; `showModal()` puts it in the top layer regardless, above the toasts. -->
{#if popup}
	<PromoPopup id={popup.id} variant={popup.variant} title={popup.title} body={popup.body} />
{/if}

<!--
	The live region is mounted once, here, so that a `toasts.show()` anywhere in the app has
	somewhere to land. Mounting it per page would announce the region again on every
	navigation.
-->
<Toast />
