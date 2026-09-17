<script lang="ts">
	import ChangePasswordForm from '#lib/components/settings/ChangePasswordForm.svelte';
	import DeleteAccountDialog from '#lib/components/settings/DeleteAccountDialog.svelte';
	import MarketingOptInToggle from '#lib/components/settings/MarketingOptInToggle.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import { getAccountOverview } from '#lib/remote/settings.remote';
	import { formatCredits } from '#lib/utils/credits';
	import { formatDate } from '#lib/utils/dates';

	let { data } = $props();

	const PROVIDER_LABELS: Record<string, string> = {
		credential: 'Email and password',
		google: 'Google'
	};
</script>

<svelte:head><title>Settings — teggrouter</title></svelte:head>

<h1>Settings</h1>

<section>
	<h2>Account</h2>
	<dl>
		<dt>Name</dt>
		<dd>{data.name}</dd>
		<dt>Email</dt>
		<dd>{data.email}</dd>
		<dt>Member since</dt>
		<dd>{formatDate(data.createdAt)}</dd>
	</dl>
</section>

<section>
	<h2>Email</h2>

	{#if data.emailVerified}
		<p class="note">
			<strong>{data.email}</strong> is confirmed. Receipts and low-balance warnings go here.
		</p>
	{:else}
		<p class="unconfirmed" role="status">
			<strong>{data.email}</strong> has not been confirmed. Receipts and low-balance warnings are
			sent to it anyway, so if the address is wrong you will not hear when the balance runs down.
			<a href="/verify-email">Confirm it now</a>.
		</p>
	{/if}

	<MarketingOptInToggle checked={data.marketingOptIn} />
</section>

<svelte:boundary>
	{#snippet pending()}
		<Skeleton height="10rem" label="Loading account details" />
	{/snippet}

	{#await getAccountOverview() then overview}
		<section>
			<h2>Sign-in</h2>
			<p class="note">
				{#if overview.providers.length === 0}
					No sign-in method is attached to this account.
				{:else}
					You sign in with {overview.providers.map((p) => PROVIDER_LABELS[p] ?? p).join(' and ')}.
				{/if}
			</p>
			{#if overview.hasPassword}
				<ChangePasswordForm />
			{/if}
		</section>

		<section>
			<h2>Your data</h2>
			<p class="note">
				<!--
					Honest about the mechanism rather than implying a button exists: §8.12 routes
					export requests through support, where a person compiles and sends the file.
				-->
				To receive a copy of everything this account holds — profile, purchases and usage — open a support
				ticket and ask for a data export. We reply with a JSON file.
			</p>
			<p><a href="/support">Open a support ticket</a></p>
		</section>

		<section class="danger">
			<h2>Delete account</h2>
			<p class="note">
				Deleting is immediate and permanent. Your remaining
				<strong>{formatCredits(overview.balance)} credits are forfeited</strong> — closing an account
				is not a way to get a refund.
			</p>
			<DeleteAccountDialog
				hasPassword={overview.hasPassword}
				balance={overview.balance}
				activeKeys={overview.activeKeys}
			/>
		</section>
	{/await}
</svelte:boundary>

<style>
	h1 {
		margin-bottom: var(--space-6);
	}

	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-3);
	}

	section {
		max-width: var(--measure);
		padding-bottom: var(--space-6);
		margin-bottom: var(--space-6);
		border-bottom: 1px solid var(--line);
	}

	section:last-child {
		border-bottom: 0;
	}

	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: var(--space-2) var(--space-5);
		margin: 0;
	}

	dt {
		font-size: var(--text-sm);
		color: var(--muted);
	}

	dd {
		margin: 0;
	}

	.note {
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.unconfirmed {
		margin-bottom: var(--space-4);
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in oklch, var(--warning) 40%, var(--line));
		border-radius: var(--radius-md);
		color: var(--warning);
		font-size: var(--text-sm);
	}

	/* The only section that can destroy something is the only one with a coloured edge. */
	.danger {
		border-left: 2px solid var(--danger);
		padding-left: var(--space-4);
	}
</style>
