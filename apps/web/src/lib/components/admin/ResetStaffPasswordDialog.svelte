<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import { toasts } from '#lib/components/ui/toasts.svelte';
	import {
		setStaffPassword,
		type StaffList,
		type StaffMember
	} from '#lib/remote/admin-staff.remote';

	type Props = { open?: boolean; member: StaffMember; policy: StaffList['policy'] };

	let { open = $bindable(false), member, policy }: Props = $props();

	let password = $state('');
	let confirm = $state('');
	let working = $state(false);
	let failure = $state<string | null>(null);

	const who = $derived(member.name || member.email);
	const mismatch = $derived(confirm.length > 0 && confirm !== password);
	/*
	 * Said rather than prevented. `maxlength` on the input would truncate a paste from a password
	 * manager in silence: both fields would hold the same short value, so nothing would look
	 * wrong, and the admin would hand over the password they copied while the account got its
	 * first `policy.maxLength` characters. The ceiling is the server's, and disabling the button
	 * without naming it is the defect this reads back.
	 */
	const tooLong = $derived(password.length > policy.maxLength);
	const ready = $derived(
		password.length >= policy.minLength &&
			password.length <= policy.maxLength &&
			confirm === password
	);

	/*
	 * Escape and the backdrop close the dialog without passing through any handler of ours, so
	 * the clearing hangs off `open` rather than off the Cancel button. The plaintext lives here
	 * and in the request, and it stops existing here the moment the dialog is not open.
	 */
	$effect(() => {
		if (!open) {
			password = '';
			confirm = '';
			failure = null;
		}
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		working = true;
		failure = null;
		try {
			const result = await setStaffPassword({ userId: member.id, newPassword: password });
			if (!result.ok) {
				failure = result.message;
				return;
			}
			open = false;
			toasts.show(result.message, 'success');
		} catch {
			// Kept open on failure: the decision has not been carried out, and a dialog that
			// closes looks exactly like one that succeeded.
			failure = 'The password was not changed. Try again.';
		} finally {
			working = false;
		}
	}
</script>

<Dialog bind:open title="Set a new password for {who}?">
	<p>
		This sets the password on <strong>{member.email}</strong> straight away. No mail is sent and there
		is no link, so the new password only reaches them if you pass it on yourself.
	</p>

	<p>
		Every session that account has open ends, on every device. The two-factor enrolment is not
		touched — they still need their authenticator app to get in.
	</p>

	{#if !member.hasPassword}
		<p>
			This account has no password on file. Staff sign in at /admin/login with an email address and
			a password and nothing else, so until one is set here it has no way in.
		</p>
	{/if}

	{#if member.role === 'admin'}
		<p>
			{who} is an admin. Whoever ends up holding this password can read every balance on the platform,
			adjust credits and ban accounts.
		</p>
	{/if}

	<!-- The fields live in a form so Enter commits from either of them; the button that submits
		 it sits in the footer and reaches back by `form=`. -->
	<form id="staff-password-form" onsubmit={submit}>
		<div class="field">
			<label for="staff-password">New password</label>
			<input
				id="staff-password"
				type="password"
				autocomplete="new-password"
				bind:value={password}
				required
			/>
			<p class="hint">
				Between {policy.minLength} and {policy.maxLength} characters. It is not shown again after this,
				so have it somewhere you can pass it on from before you continue.
			</p>
		</div>

		<div class="field">
			<label for="staff-password-confirm">Type it again</label>
			<!-- Self-service password changes have no confirm field because the person can just
				 try again. A typo here is handed to somebody else, who cannot. -->
			<input
				id="staff-password-confirm"
				type="password"
				autocomplete="new-password"
				bind:value={confirm}
				required
			/>
		</div>

		{#if tooLong}
			<p class="issue" role="alert">
				That is longer than {policy.maxLength} characters, which is the most this accepts.
			</p>
		{/if}

		{#if mismatch}
			<p class="issue" role="alert">The two entries do not match.</p>
		{/if}

		{#if failure}
			<p class="issue" role="alert">{failure}</p>
		{/if}
	</form>

	<p class="consequence">
		{#if member.hasPassword}
			Once you press this, {member.email} can no longer sign in with the password they have now.
		{:else}
			Once you press this, {member.email} can sign in with the password you just typed, and could not
			before.
		{/if}
	</p>

	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)} disabled={working}>Cancel</Button>
		<Button
			variant="danger"
			type="submit"
			form="staff-password-form"
			loading={working}
			disabled={!ready}
		>
			Set the password
		</Button>
	{/snippet}
</Dialog>

<style>
	p {
		margin-bottom: var(--space-3);
	}

	form {
		margin-bottom: var(--space-4);
	}

	.field {
		margin-bottom: var(--space-4);
	}

	label {
		display: block;
		margin-bottom: var(--space-2);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	input {
		width: 100%;
		height: 2.375rem;
		padding-inline: var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: var(--text-base);
	}

	.hint {
		margin-top: var(--space-2);
		margin-bottom: 0;
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.issue {
		color: var(--danger);
		font-size: var(--text-sm);
	}

	.consequence {
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
