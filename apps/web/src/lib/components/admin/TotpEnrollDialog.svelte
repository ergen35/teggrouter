<script lang="ts">
	/*
	 * Named `TotpEnrollDialog` because §7bis names it that. It renders a section, not a dialog,
	 * and that is the deliberate part.
	 *
	 * A native `<dialog>` closes on Escape and on a backdrop click, with no handler in between.
	 * The backup codes below are shown exactly once — better-auth does not hand them out a second
	 * time — so a container that a stray keypress can dismiss is a container that can destroy the
	 * only copy of them. And enrolment is not an interruption to this page:
	 * `(dash)/+layout.server.ts` sends every staff account here before any other admin page opens,
	 * so it is the reason the page exists. Renaming the file to match would be the honest fix; the
	 * name is what §7bis and the route plan already refer to, so the reasoning is written here
	 * instead.
	 */
	import QRCode from 'qrcode';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { authClient } from '#lib/auth-client';
	import { toasts } from '#lib/components/ui/toasts.svelte';

	type Props = {
		/** From the session. A server-reported enrolment and a just-completed one must read alike. */
		enrolled: boolean;
		/**
		 * Fired once verification succeeds. The page's `data.twoFactorEnabled` came from a load
		 * that ran before this happened, and nothing here invalidates it, so a page that gates
		 * anything on enrolment would go on telling a just-enrolled admin they are not.
		 */
		onEnrolled?: () => void;
	};

	let { enrolled, onEnrolled }: Props = $props();

	// `done` is derived so a server-reported enrolment and a just-completed one read the same.
	let justConfirmed = $state(false);
	let step = $state<'idle' | 'verify'>('idle');
	const done = $derived(enrolled || justConfirmed);
	let password = $state('');
	let code = $state('');
	let pending = $state(false);
	let failure = $state<string | null>(null);

	let totpUri = $state('');
	/** The QR module matrix. Rendered as elements rather than injected markup, so no raw
	 *  string ever reaches the DOM and the modules take the theme's own ink. */
	let qr = $state<{ size: number; dark: boolean[] } | null>(null);
	let backupCodes = $state<string[]>([]);

	/** The shared secret, for anyone typing it in by hand instead of scanning. */
	const secret = $derived(totpUri ? (new URL(totpUri).searchParams.get('secret') ?? '') : '');

	async function enable(event: SubmitEvent) {
		event.preventDefault();
		pending = true;
		failure = null;

		const { data: result, error } = await authClient.twoFactor.enable({ password });

		if (error || !result) {
			failure = 'That password was not accepted.';
			pending = false;
			return;
		}

		// `enable` is typed as a union: the OTP variant carries no secret to show.
		if (result.method !== 'totp') {
			failure = 'This account is set up for one-time codes by email, not an authenticator app.';
			pending = false;
			return;
		}

		totpUri = result.totpURI;
		backupCodes = result.backupCodes ?? [];
		// Nothing below this point needs it, and the input that held it is about to unmount while
		// the component stays mounted for the rest of the visit. `ResetStaffPasswordDialog` clears
		// its plaintext the same way, and one plaintext should not outlive the other.
		password = '';
		const encoded = QRCode.create(result.totpURI, { errorCorrectionLevel: 'M' });
		qr = {
			size: encoded.modules.size,
			dark: Array.from(encoded.modules.data, (bit) => bit === 1)
		};
		step = 'verify';
		pending = false;
	}

	async function verify(event: SubmitEvent) {
		event.preventDefault();
		pending = true;
		failure = null;

		const { error } = await authClient.twoFactor.verifyTotp({ code });

		if (error) {
			failure = 'That code was not accepted. Codes expire every 30 seconds.';
			pending = false;
			return;
		}

		justConfirmed = true;
		pending = false;
		onEnrolled?.();
		toasts.show('Two-factor authentication is on', 'success');
	}
</script>

<section>
	<div class="head">
		<h2>Two-factor authentication</h2>
		{#if done}
			<Badge tone="success">On</Badge>
		{:else}
			<Badge tone="warning">Required</Badge>
		{/if}
	</div>

	{#if done}
		<p>Your account asks for a code from your authenticator app at every sign-in.</p>

		{#if backupCodes.length}
			<!--
				The codes live in this component's state and nowhere else, and better-auth hands them
				out once. Confirming the first code swaps this branch in, so without this the button
				the page tells you to press is what destroys them.
			-->
			<div class="codes">
				<p class="label">Backup codes — each works once</p>
				<ul>
					{#each backupCodes as backup (backup)}
						<li>{backup}</li>
					{/each}
				</ul>
				<p class="warn">
					These are still shown only here. Leaving this page ends that, not the button you just
					pressed — save them now, or losing your phone means losing the account.
				</p>
			</div>
		{:else}
			<p>Keep your backup codes somewhere you can reach without this device.</p>
		{/if}
	{:else if step === 'idle'}
		<p>
			Every staff account needs an authenticator app, because staff can read other people's balances
			and usage. You cannot reach the rest of the admin area until this is done.
		</p>

		<form onsubmit={enable}>
			<label for="password">Confirm your password</label>
			<input
				id="password"
				type="password"
				autocomplete="current-password"
				bind:value={password}
				required
			/>
			<Button variant="primary" type="submit" loading={pending}>Set up</Button>
		</form>
	{:else}
		<p>Scan this with your authenticator app, then enter the code it shows.</p>

		<div class="enrol">
			{#if qr}
				<!-- Encoded locally from the URI; the secret never leaves this page. -->
				<svg
					class="qr"
					viewBox="0 0 {qr.size} {qr.size}"
					role="img"
					aria-label="QR code for your authenticator app"
					shape-rendering="crispEdges"
				>
					{#each qr.dark as isDark, i (i)}
						{#if isDark}
							<rect x={i % qr.size} y={Math.floor(i / qr.size)} width="1" height="1" />
						{/if}
					{/each}
				</svg>
			{/if}

			<div class="manual">
				<p class="label">Or enter this key by hand</p>
				<code>{secret}</code>

				{#if backupCodes.length}
					<p class="label">Backup codes — each works once</p>
					<ul>
						{#each backupCodes as backup (backup)}
							<li>{backup}</li>
						{/each}
					</ul>
					<p class="warn">
						This is the only time these are shown. Save them before you continue, or losing your
						phone means losing the account.
					</p>
				{/if}
			</div>
		</div>

		<form onsubmit={verify}>
			<label for="code">Code from your app</label>
			<input
				id="code"
				inputmode="numeric"
				autocomplete="one-time-code"
				maxlength="6"
				bind:value={code}
				required
			/>
			<Button variant="primary" type="submit" loading={pending}>Turn on</Button>
		</form>
	{/if}

	{#if failure}
		<p class="failure" role="alert">{failure}</p>
	{/if}
</section>

<style>
	/*
	 * A copy of the page's own `section` rule rather than an inheritance of it: Svelte scopes
	 * styles per component, so the page's rule does not reach this element and the two sections
	 * would otherwise not line up.
	 */
	section {
		max-width: 44rem;
		border-top: 1px solid var(--line);
		padding-top: var(--space-4);
		margin-bottom: var(--space-7);
	}

	.head {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin-bottom: var(--space-3);
	}

	h2 {
		font-size: var(--text-md);
	}

	p {
		color: var(--muted);
	}

	form {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-2);
		max-width: 20rem;
	}

	label {
		font-size: var(--text-sm);
		font-weight: 500;
	}

	input {
		width: 100%;
		height: 2.375rem;
		padding-inline: var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
	}

	#code {
		font-family: var(--font-mono);
		letter-spacing: 0.3em;
	}

	.enrol {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-6);
		margin-bottom: var(--space-5);
	}

	.qr {
		width: 10rem;
		height: 10rem;
		/* Modules in the theme's ink on the theme's ground, with a quiet-zone of padding. */
		fill: var(--text);
		background: var(--bg);
		padding: var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
	}

	.manual {
		flex: 1;
		min-width: 14rem;
	}

	/* Outside `.enrol` there is no flex parent to hold the list to a readable width. */
	.codes {
		max-width: 22rem;
		margin-bottom: var(--space-4);
	}

	.label {
		margin: 0 0 var(--space-1);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	code {
		display: block;
		margin-bottom: var(--space-4);
		padding: var(--space-2);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		font-size: var(--text-sm);
		word-break: break-all;
	}

	ul {
		list-style: none;
		margin: 0 0 var(--space-2);
		padding: 0;
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: var(--space-1) var(--space-3);
		font-family: var(--font-mono);
		font-size: var(--text-sm);
	}

	.warn {
		color: var(--warning);
		font-size: var(--text-sm);
	}

	.failure {
		color: var(--danger);
		font-size: var(--text-sm);
	}
</style>
