<script lang="ts">
	import { USAGE_EXPORT_LIMIT } from '#lib/config/data-export';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import Table from '#lib/components/ui/Table.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import { toasts } from '#lib/components/ui/toasts.svelte';
	import CreditAdjustmentForm from '#lib/components/admin/CreditAdjustmentForm.svelte';
	import ExportUserDataButton from '#lib/components/admin/ExportUserDataButton.svelte';
	import { formatUsd } from '@teggrouter/shared';
	import { formatCreditDelta, formatCredits } from '#lib/utils/credits';
	import { formatDate, formatDateTime } from '#lib/utils/dates';
	import { banUser, unbanUser, type UserDetail } from '#lib/remote/admin-users.remote';

	type Props = { detail: UserDetail };

	let { detail }: Props = $props();

	const profile = $derived(detail.profile);
	const billing = $derived(detail.billing);
	const usage = $derived(detail.usage);

	let banOpen = $state(false);

	/*
	 * A form result is a fresh object on every submit, so identity is enough to act on one
	 * exactly once. Plain `let` rather than `$state`: the effect must not depend on what it
	 * writes, or it re-runs itself.
	 */
	let handledBan: unknown = null;
	let handledUnban: unknown = null;

	$effect(() => {
		const result = banUser.result;
		if (!result || result === handledBan) return;
		handledBan = result;
		if (result.ok) {
			banOpen = false;
			toasts.show(result.message, 'neutral');
		}
	});

	$effect(() => {
		const result = unbanUser.result;
		if (!result || result === handledUnban) return;
		handledUnban = result;
		if (result.ok) toasts.show(result.message, 'neutral');
	});

	/*
	 * The user's own settings page names these providers in the same words. Two screens
	 * describing one account in two vocabularies is how 'credential' reaches an admin's eyes.
	 * The raw provider id is the fallback for one added later.
	 */
	const PROVIDER_LABELS: Record<string, string> = {
		credential: 'Email and password',
		google: 'Google'
	};

	const ADJUSTMENT_LABELS: Record<string, string> = {
		gift: 'Gift',
		bonus: 'Bonus',
		reconciliation: 'Reconciliation',
		correction: 'Correction'
	};

	/*
	 * Each tone is paired with the word that goes next to it, the way `PaymentsTable` pairs them
	 * for this same purchase status: 'succeeded' and 'timeout' are column values, not English.
	 */
	const purchaseTone = (status: string) =>
		status === 'succeeded' ? 'success' : status === 'failed' ? 'danger' : 'warning';

	const PURCHASE_LABEL: Record<string, string> = {
		succeeded: 'Succeeded',
		pending: 'Pending',
		failed: 'Failed'
	};

	const usageTone = (status: string) =>
		status === 'success' ? 'success' : status === 'timeout' ? 'warning' : 'danger';

	const USAGE_LABEL: Record<string, string> = {
		success: 'Success',
		error: 'Error',
		timeout: 'Timed out'
	};
</script>

{#snippet purchasesTab()}
	{#if detail.purchases.length === 0}
		<p class="empty">No purchases on this account.</p>
	{:else}
		<Table caption="Purchases" hideCaption>
			<thead>
				<tr>
					<th>Date</th>
					<th data-numeric>Paid</th>
					<th data-numeric>Credits</th>
					<th>Status</th>
				</tr>
			</thead>
			<tbody>
				{#each detail.purchases as purchase (purchase.id)}
					<tr>
						<td>{formatDate(purchase.createdAt)}</td>
						<td data-numeric>{formatUsd(purchase.amountCents)}</td>
						<td data-numeric>{formatCredits(purchase.creditsGranted)}</td>
						<td>
							<Badge tone={purchaseTone(purchase.status)}>
								{PURCHASE_LABEL[purchase.status] ?? purchase.status}
							</Badge>
						</td>
					</tr>
				{/each}
			</tbody>
		</Table>
	{/if}
{/snippet}

{#snippet adjustmentsTab()}
	{#if detail.adjustments.length === 0}
		<p class="empty">
			No adjustments on this account. Anything written below appears here and in the user's own
			credit history.
		</p>
	{:else}
		<Table caption="Credit adjustments" hideCaption>
			<thead>
				<tr>
					<th>Date</th>
					<th data-numeric>Credits</th>
					<th>Label</th>
					<th>Reason</th>
					<th>By</th>
				</tr>
			</thead>
			<tbody>
				{#each detail.adjustments as adjustment (adjustment.id)}
					<tr>
						<td>{formatDateTime(adjustment.createdAt)}</td>
						<td data-numeric>{formatCreditDelta(adjustment.amount)}</td>
						<td>{ADJUSTMENT_LABELS[adjustment.label] ?? adjustment.label}</td>
						<td class="reason">{adjustment.reason}</td>
						<!-- The author's account can be deleted; the movement is still a record. -->
						<td>{adjustment.createdByEmail ?? '—'}</td>
					</tr>
				{/each}
			</tbody>
		</Table>
	{/if}
{/snippet}

{#snippet keysTab()}
	{#if detail.keys.length === 0}
		<p class="empty">No API keys have been created on this account.</p>
	{:else}
		<Table caption="API keys" hideCaption>
			<thead>
				<tr>
					<th>Name</th>
					<th>Prefix</th>
					<th>Created</th>
					<th>Last used</th>
					<th>Status</th>
				</tr>
			</thead>
			<tbody>
				{#each detail.keys as key (key.id)}
					<tr>
						<td>{key.name}</td>
						<td data-mono>{key.keyPrefix}…</td>
						<td>{formatDate(key.createdAt)}</td>
						<td>{key.lastUsedAt ? formatDateTime(key.lastUsedAt) : 'never'}</td>
						<td>
							<Badge tone={key.revokedAt ? 'neutral' : 'success'}>
								{key.revokedAt ? 'Revoked' : 'Active'}
							</Badge>
						</td>
					</tr>
				{/each}
			</tbody>
		</Table>
	{/if}
{/snippet}

{#snippet usageTab()}
	{#if usage.requests === 0}
		<p class="empty">No requests in the last {usage.windowDays} days.</p>
	{:else}
		<p class="summary">
			{usage.requests} request{usage.requests === 1 ? '' : 's'} in the last {usage.windowDays} days,
			{formatCredits(usage.credits)} credits reported.
		</p>
		{#if usage.unbilled > 0}
			<!--
				The §8.1bis case, in the same words the user's own usage page uses: `cost_credits`
				is null when a request failed or its tier could not be resolved.
			-->
			<p class="summary">
				{usage.unbilled} of them carried no cost and were not charged — each either failed, or its tier
				could not be resolved.
			</p>
		{/if}

		<Table caption="Recent requests" hideCaption>
			<thead>
				<tr>
					<th>When</th>
					<th>Model</th>
					<th data-numeric>Tokens</th>
					<th data-numeric>Latency</th>
					<th data-numeric>Credits</th>
					<th>Status</th>
				</tr>
			</thead>
			<tbody>
				{#each usage.rows as row (row.id)}
					<tr>
						<td>{formatDateTime(row.at)}</td>
						<td>{row.displayName ?? row.model}</td>
						<td data-numeric>{row.tokens ?? '—'}</td>
						<td data-numeric>{row.latencyMs === null ? '—' : `${row.latencyMs} ms`}</td>
						<!-- An em dash, not a zero: nothing was charged, which is not the same as free. -->
						<td data-numeric>{row.credits === null ? '—' : formatCredits(row.credits)}</td>
						<td>
							<Badge tone={usageTone(row.status)}>{USAGE_LABEL[row.status] ?? row.status}</Badge>
						</td>
					</tr>
				{/each}
			</tbody>
		</Table>
	{/if}
{/snippet}

<header>
	<h1>{profile.name || profile.email}</h1>
	<p class="email">{profile.email}</p>
	<div class="badges">
		{#if profile.banned}
			<Badge tone="danger">Banned</Badge>
		{/if}
		{#if profile.staff}
			<Badge>{profile.staff === 'admin' ? 'Admin' : 'Moderator'}</Badge>
		{/if}
		{#if profile.twoFactorEnabled}
			<Badge>Two-factor on</Badge>
		{/if}
	</div>
</header>

<dl class="meta">
	<dt>Joined</dt>
	<dd>{formatDate(profile.createdAt)}</dd>

	<dt>Signed in with</dt>
	<dd>
		{detail.signInMethods.length > 0
			? detail.signInMethods.map((p) => PROVIDER_LABELS[p] ?? p).join(', ')
			: 'no method recorded'}
	</dd>

	<dt>Email verified</dt>
	<dd>{profile.emailVerified ? 'Yes' : 'No'}</dd>

	<dt>Marketing email</dt>
	<dd>{profile.marketingOptIn ? 'Opted in' : 'Not opted in'}</dd>

	<dt>Account id</dt>
	<!-- Selectable, because it is what gets pasted into the ticket this account came up in. -->
	<dd><code>{profile.id}</code></dd>
</dl>

{#if profile.banned}
	<p class="ban-notice">
		<strong>This account is banned.</strong>
		Reason: {profile.banReason ?? 'none recorded'}. It cannot sign in, and the API keys revoked when
		the ban was applied stay revoked.
		{#if profile.banExpires}
			The ban lifts on {formatDate(profile.banExpires)}.
		{:else}
			The ban has no end date; it stays until an admin lifts it.
		{/if}
	</p>
{/if}

<section>
	<h2>Balance</h2>
	<!--
		No headline figure at all when there is no `user_billing` row. A large "0 credits" above
		"no billing record" is this screen inventing the one number it exists to report.
	-->
	{#if billing}
		<p class="balance">{formatCredits(billing.balance)} <span>credits</span></p>
		<p class="note">
			{#if billing.lastPurchaseCredits}
				Last purchase granted {formatCredits(billing.lastPurchaseCredits)} credits.
			{:else}
				No purchase on this account yet.
			{/if}
		</p>
	{:else}
		<p class="note">No billing record on this account, so it has no balance to show.</p>
	{/if}
</section>

<section>
	<h2>History</h2>
	<Tabs
		name="user-history"
		items={[
			{ id: 'purchases', label: 'Purchases', content: purchasesTab },
			{ id: 'adjustments', label: 'Adjustments', content: adjustmentsTab },
			{ id: 'keys', label: 'API keys', content: keysTab },
			{ id: 'usage', label: 'Recent usage', content: usageTab }
		]}
	/>
</section>

<section>
	<h2>Adjust credits</h2>
	<!--
		`addCreditAdjustment` refuses an account with no billing row, so the form here could only
		fail — and the consequence sentence above its button would have to name a balance that does
		not exist in order to get there.
	-->
	{#if billing}
		<CreditAdjustmentForm userId={profile.id} email={profile.email} balance={billing.balance} />
	{:else}
		<p class="note">No billing record on this account, so there is no balance to adjust.</p>
	{/if}
</section>

<section>
	<h2>Account access</h2>

	<!--
		Banned first, and unconditionally: lifting a ban is never the dangerous direction, and an
		account that was banned before it was given a staff role would otherwise have no way back.
	-->
	{#if profile.banned}
		<form {...unbanUser} class="stack">
			<!--
				Stated above the control, with the figures rather than the idea of them. Lifting a
				ban is not the irreversible direction, so it is an inline form and not a dialog.
			-->
			<p class="note">
				Lifting the ban lets <strong>{profile.email}</strong> sign in again. The API keys revoked by
				the ban stay revoked — this account will need to create new ones.
				{#if billing}
					Its balance of <strong>{formatCredits(billing.balance)} credits</strong> is unchanged; a ban
					never took credits away.
				{:else}
					It has no billing record, so there is no balance to report.
				{/if}
			</p>

			<input {...unbanUser.fields.userId.as('hidden', profile.id)} />

			{#each unbanUser.fields.allIssues() ?? [] as issue (issue.message)}
				<p class="issue" role="alert">{issue.message}</p>
			{/each}
			{#if unbanUser.result && !unbanUser.result.ok}
				<p class="issue" role="alert">{unbanUser.result.message}</p>
			{/if}

			<div>
				<Button variant="primary" type="submit" loading={Boolean(unbanUser.pending)}>
					Lift the ban
				</Button>
			</div>
		</form>
	{:else if !detail.ban.allowed}
		<p class="note">{detail.ban.blockedReason}</p>
	{:else}
		<p class="note">This account can sign in and call the API.</p>
		<Button variant="danger" onclick={() => (banOpen = true)}>Ban this account</Button>

		<Dialog bind:open={banOpen} title="Ban this account">
			<!-- The consequence, in full, immediately above the control that commits it. -->
			<p>
				Banning <strong>{profile.email}</strong> ends its access now.
				{#if detail.activeKeys > 0}
					It can no longer sign in, and its
					<strong>{detail.activeKeys} active API key{detail.activeKeys === 1 ? '' : 's'}</strong>
					{detail.activeKeys === 1 ? 'is' : 'are'} revoked.
					{#if detail.keyDriver === 'litellm'}
						Requests made with {detail.activeKeys === 1 ? 'it' : 'them'} stop working.
					{:else}
						<!--
							No gateway is configured, so revoking marks our records and reaches nothing.
							Saying "requests stop working" here would promise an effect this deployment
							cannot produce.
						-->
						No gateway is configured on this deployment, so that is a change to our records and nothing
						else.
					{/if}
				{:else}
					It can no longer sign in. It has no active API keys.
				{/if}
				{#if billing}
					Its balance of <strong>{formatCredits(billing.balance)} credits</strong> stays on the account
					and is not refunded.
				{:else}
					It has no billing record, so there is no balance to keep or refund.
				{/if}
				The ban has no end date, and lifting it later restores sign-in but does not bring the keys back.
			</p>

			<!--
				The form and both buttons live in `children`. Dialog's `footer` snippet renders
				outside the `<form>` element, so a submit button placed there submits nothing.
			-->
			<form {...banUser} class="stack">
				<input {...banUser.fields.userId.as('hidden', profile.id)} />

				<div>
					<label for="ban-reason">Why</label>
					<textarea {...banUser.fields.reason.as('text')} id="ban-reason" rows="3" maxlength="500"
					></textarea>
					<p class="hint">Recorded on the account. The user is not shown it.</p>
				</div>

				{#each banUser.fields.allIssues() ?? [] as issue (issue.message)}
					<p class="issue" role="alert">{issue.message}</p>
				{/each}
				{#if banUser.result && !banUser.result.ok}
					<p class="issue" role="alert">{banUser.result.message}</p>
				{/if}

				<div class="actions">
					<Button variant="ghost" type="button" onclick={() => (banOpen = false)}>Cancel</Button>
					<Button variant="danger" type="submit" loading={Boolean(banUser.pending)}>
						Ban {profile.email}
					</Button>
				</div>
			</form>
		</Dialog>
	{/if}
</section>

<section>
	<h2>Data export</h2>
	<p class="note">
		Builds a JSON file with this account's profile, billing, purchases, adjustments, API key names
		and request history, and downloads it to this machine. Attach it to the ticket that asked for it
		— there is no self-service export, so this is how a data request gets answered. Passwords,
		session tokens and API key secrets are not in the file.
	</p>
	<!--
		The cap is named here rather than only recorded inside the payload. A data request answered
		with a silently shortened history is answered wrongly, and the person attaching the file is
		the only one who can notice.
	-->
	<p class="note">
		Request history is capped at the {USAGE_EXPORT_LIMIT.toLocaleString('en-US')} most recent rows. The
		file records whether that cap was reached; if it was, the account has more history than the export
		contains.
	</p>
	<ExportUserDataButton userId={profile.id} email={profile.email} />
</section>

<style>
	header {
		margin-bottom: var(--space-5);
	}

	h1 {
		font-size: var(--text-xl);
		margin: 0 0 var(--space-1);
	}

	h2 {
		font-size: var(--text-md);
		margin-bottom: var(--space-3);
	}

	.email {
		margin: 0;
		font-family: var(--font-mono);
		font-size: var(--text-sm);
		color: var(--muted);
	}

	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-3);
	}

	.meta {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: var(--space-2) var(--space-5);
		margin: 0 0 var(--space-6);
		max-width: var(--measure);
	}

	.meta dt {
		font-size: var(--text-sm);
		color: var(--muted);
	}

	.meta dd {
		margin: 0;
		font-size: var(--text-sm);
		overflow-wrap: anywhere;
	}

	/*
	 * The same construction the sandbox notice on the user's API keys page uses, in the danger
	 * hue: a hairline and coloured text rather than a filled block.
	 */
	.ban-notice {
		max-width: var(--measure);
		margin-bottom: var(--space-6);
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in oklch, var(--danger) 40%, var(--line));
		border-radius: var(--radius-md);
		color: var(--danger);
		font-size: var(--text-sm);
	}

	section {
		padding-top: var(--space-5);
		margin-top: var(--space-5);
		border-top: 1px solid var(--line);
	}

	.balance {
		margin: 0 0 var(--space-2);
		font-size: var(--text-xl);
		font-variant-numeric: tabular-nums;
		line-height: 1.1;
	}

	.balance span {
		font-size: var(--text-base);
		color: var(--muted);
	}

	.note,
	.summary,
	.empty,
	.hint {
		max-width: var(--measure);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.note {
		margin-bottom: var(--space-4);
	}

	.summary {
		margin-bottom: var(--space-3);
	}

	.reason {
		max-width: 32ch;
		color: var(--muted);
	}

	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		align-items: flex-start;
	}

	.stack > div {
		width: 100%;
	}

	label {
		display: block;
		margin-bottom: var(--space-2);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}

	textarea {
		width: 100%;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: var(--text-base);
		resize: vertical;
	}

	.hint {
		margin-top: var(--space-2);
	}

	.issue {
		margin: 0;
		color: var(--danger);
		font-size: var(--text-sm);
	}

	.actions {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
	}
</style>
