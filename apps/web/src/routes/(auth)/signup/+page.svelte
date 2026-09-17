<script lang="ts">
	import AuthForm from '#lib/components/auth/AuthForm.svelte';

	let { data } = $props();
</script>

<svelte:head><title>Create an account — teggrouter</title></svelte:head>

<AuthForm
	mode="signup"
	googleEnabled={data.googleEnabled}
	mailDriver={data.mailDriver}
	next={data.next}
/>
