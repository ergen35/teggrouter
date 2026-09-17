<script lang="ts">
	import { Download } from 'lucide-svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { toasts } from '#lib/components/ui/toasts.svelte';
	import { isoDate } from '#lib/utils/dates';
	import { exportUserData } from '#lib/remote/admin-users.remote';

	type Props = { userId: string; email: string };

	let { userId, email }: Props = $props();

	let working = $state(false);

	/*
	 * A command rather than a link to a download endpoint: nothing is compiled until an admin
	 * presses this, and the file never becomes a URL that could be forwarded by accident.
	 */
	async function download() {
		working = true;
		try {
			const payload = await exportUserData(userId);
			const url = URL.createObjectURL(
				new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
			);

			// Firefox only follows `download` on an anchor that is in the document.
			const anchor = document.createElement('a');
			anchor.href = url;
			anchor.download = `teggrouter-account-${userId}-${isoDate(new Date())}.json`;
			document.body.append(anchor);
			anchor.click();
			anchor.remove();

			// Revoking synchronously can cancel the download before the browser has read the blob.
			setTimeout(() => URL.revokeObjectURL(url), 0);

			toasts.show(`Export for ${email} downloaded.`, 'success');
		} catch {
			toasts.show('The export could not be built. Nothing was downloaded.', 'danger');
		} finally {
			working = false;
		}
	}
</script>

<Button onclick={download} loading={working}>
	<Download size={15} aria-hidden="true" />
	Download JSON export
</Button>
