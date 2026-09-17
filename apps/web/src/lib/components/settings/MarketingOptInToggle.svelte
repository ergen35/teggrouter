<script lang="ts">
	import { authClient } from '#lib/auth-client';
	import { toasts } from '#lib/components/ui/toasts.svelte';

	type Props = { checked: boolean };

	let { checked }: Props = $props();

	/*
	 * The prop stays the source of truth until the user acts; `override` holds the answer to
	 * their click until the next page load confirms it. Seeding a `$state` from the prop would
	 * capture only its first value and quietly ignore every one after.
	 */
	let override = $state<boolean | null>(null);
	let saving = $state(false);

	const value = $derived(override ?? checked);

	async function change(next: boolean) {
		const previous = value;
		// Moved first so the control answers the click, then put back if the server disagrees.
		override = next;
		saving = true;
		try {
			const { error } = await authClient.updateUser({ marketingOptIn: next });
			if (error) throw new Error(error.message);
			toasts.show(next ? 'You will receive product emails.' : 'You are unsubscribed.', 'success');
		} catch {
			override = previous;
			toasts.show('That could not be saved. Try again.', 'danger');
		} finally {
			saving = false;
		}
	}
</script>

<label>
	<input
		type="checkbox"
		checked={value}
		disabled={saving}
		onchange={(event) => change(event.currentTarget.checked)}
	/>
	<span>
		<strong>Product and pricing emails</strong>
		<!--
			Unticked by default, and the description says what arrives rather than what it feels
			like. Transactional mail — receipts, low-balance warnings — is not covered by this and
			cannot be switched off, which is the part people are usually surprised by.
		-->
		<small>
			Occasional email about new models and pricing changes. Receipts and low-balance warnings are
			sent either way.
		</small>
	</span>
</label>

<style>
	label {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		max-width: var(--measure);
		cursor: pointer;
	}

	input {
		margin-top: 0.2rem;
	}

	span {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	small {
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
