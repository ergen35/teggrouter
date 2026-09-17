<script lang="ts">
	import Badge from '#lib/components/ui/Badge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Table from '#lib/components/ui/Table.svelte';
	import ResetStaffPasswordDialog from '#lib/components/admin/ResetStaffPasswordDialog.svelte';
	import { formatDate } from '#lib/utils/dates';
	import type { StaffList, StaffMember } from '#lib/remote/admin-staff.remote';

	type Props = { members: StaffMember[]; policy: StaffList['policy'] };

	let { members, policy }: Props = $props();

	/** The row awaiting a password. Holding the row, not just the id, lets the dialog name it. */
	let target = $state<StaffMember | null>(null);
	/** Separate from `target` because `Dialog` binds a boolean — Escape has to write somewhere. */
	let resetting = $state(false);

	function ask(member: StaffMember) {
		target = member;
		resetting = true;
	}
</script>

{#if members.length === 0}
	<p class="empty">
		No staff accounts to show. Your own account should be in this list, so an empty table here means
		the role column is not being read the way this app expects.
	</p>
{:else}
	<Table caption="Staff accounts" hideCaption>
		<thead>
			<tr>
				<th>Name</th>
				<th>Email</th>
				<th>Role</th>
				<th>Two-factor</th>
				<th>Joined</th>
				<th><span class="visually-hidden">Actions</span></th>
			</tr>
		</thead>
		<tbody>
			{#each members as member (member.id)}
				<tr>
					<td>
						{member.name || member.email}
						{#if member.isSelf}
							<Badge>You</Badge>
						{/if}
					</td>
					<td data-mono>{member.email}</td>
					<!-- Neutral for both roles: the word carries the difference, a colour would
						 only say that one of the two is a problem. -->
					<td><Badge>{member.role === 'admin' ? 'Admin' : 'Moderator'}</Badge></td>
					<td>
						{#if member.totpEnrolled}
							<Badge tone="success">On</Badge>
						{:else}
							<Badge tone="warning">Not enrolled</Badge>
						{/if}
					</td>
					<td>{formatDate(member.joinedAt)}</td>
					<td class="action">
						{#if member.reset.allowed}
							<Button size="sm" variant="ghost" onclick={() => ask(member)}>
								{member.hasPassword ? 'Reset password' : 'Set a password'}
								<span class="visually-hidden"> for {member.name || member.email}</span>
							</Button>
						{:else}
							<!-- The sentence stands in for the control, so the absence is not read
								 as a bug. -->
							<span class="blocked">{member.reset.blockedReason}</span>
						{/if}
					</td>
				</tr>
			{/each}
		</tbody>
	</Table>
{/if}

{#if target}
	<!--
		Keyed on the member. One dialog instance serves every row — `Dialog` hardcodes
		`id="dialog-title"`, so one per row would put that id in the document N times — and
		without the key the password typed for one person would still be in the field when the
		next row opens it.
	-->
	{#key target.id}
		<ResetStaffPasswordDialog member={target} {policy} bind:open={resetting} />
	{/key}
{/if}

<style>
	.empty {
		max-width: var(--measure);
		color: var(--muted);
		font-size: var(--text-sm);
	}

	.action {
		text-align: right;
		width: 1%;
		white-space: nowrap;
	}

	.blocked {
		color: var(--muted);
		font-size: var(--text-sm);
		white-space: normal;
		display: inline-block;
		max-width: 22rem;
	}

	/* Not a global utility — `Table` and `ApiKeyTable` each declare their own copy. */
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
