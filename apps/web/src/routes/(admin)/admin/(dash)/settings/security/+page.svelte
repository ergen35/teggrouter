<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import ChangePasswordForm from '#lib/components/settings/ChangePasswordForm.svelte';
	import TotpEnrollDialog from '#lib/components/admin/TotpEnrollDialog.svelte';

	let { data } = $props();

	/*
	 * `data.twoFactorEnabled` comes from a load that ran before any enrolment done on this page,
	 * and nothing here invalidates it. Tracking the just-enrolled case keeps the link below from
	 * being withheld from the one person who has just earned it.
	 */
	let justEnrolled = $state(false);
	const enrolled = $derived(data.twoFactorEnabled || justEnrolled);
</script>

<svelte:head><title>Security — teggrouter admin</title></svelte:head>

<h1>Security</h1>

<!--
	§7.3 defines this route as password and TOTP. The password half is the same component the
	customer settings page uses: current password required, other sessions revoked on success.

	Resetting *another* staff member's password (§6.2's `admin.setUserPassword`) deliberately is
	not here. This form is the one that asks for a password you already know, and the two would
	read as the same action while being opposites. It is at `/admin/staff`, linked below.
-->
<section>
	<h2 class="solo">Password</h2>
	<ChangePasswordForm />
</section>

<TotpEnrollDialog enrolled={data.twoFactorEnabled} onEnrolled={() => (justEnrolled = true)} />

<!--
	Presentation, not enforcement: `/admin/staff` sits inside `(admin-only)/`, which 404s a
	moderator on its own. This only keeps the page from describing a screen its reader cannot open.
-->
{#if data.role === 'admin'}
	<section>
		<h2 class="solo">Other staff accounts</h2>
		<p>
			The form above changes your own password and asks for the one you have now. Setting a password
			for another admin or moderator — someone who has lost theirs — is on the staff screen, and it
			sets a password rather than sending a reset link.
		</p>
		<!--
			Gated on enrolment as well as the role. `(dash)/+layout.server.ts` sends any staff
			account without two-factor here before any other admin page opens, so the reader most
			likely to be on this page is the one that redirect just caught — and for them the button
			would land straight back on this page with nothing said. A link that returns you to where
			you were reads as broken.
		-->
		{#if enrolled}
			<Button href="/admin/staff">Open staff accounts</Button>
		{:else}
			<p>
				That screen opens once two-factor is on above. Until then every admin page sends you back
				here, this one included.
			</p>
		{/if}
	</section>
{/if}

<style>
	h1 {
		margin-bottom: var(--space-5);
	}

	section {
		max-width: 44rem;
		border-top: 1px solid var(--line);
		padding-top: var(--space-4);
		margin-bottom: var(--space-7);
	}

	.solo {
		margin-bottom: var(--space-4);
	}

	h2 {
		font-size: var(--text-md);
	}

	p {
		color: var(--muted);
		margin-bottom: var(--space-4);
	}
</style>
