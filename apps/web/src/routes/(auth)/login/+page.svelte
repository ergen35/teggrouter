<script lang="ts">
	import AuthForm from '#lib/components/auth/AuthForm.svelte';

	let { data } = $props();
</script>

<svelte:head><title>Sign in — teggrouter</title></svelte:head>

<AuthForm
	mode="signin"
	googleEnabled={data.googleEnabled}
	mailDriver={data.mailDriver}
	next={data.next}
/>
