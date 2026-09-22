<script lang="ts">
	import LegalPage from '#lib/components/legal/LegalPage.svelte';
</script>

<svelte:head>
	<title>Fair use policy — teggrouter</title>
	<meta name="description" content="What counts as reasonable use of the teggrouter API." />
</svelte:head>

<LegalPage title="Fair use policy" updated="17 September 2026">
	<p>
		You pay for what you use, so there is no quota to police. This page is about the few behaviours
		that cost other people something.
	</p>

	<h2>What we ask</h2>
	<ul>
		<li>
			<strong>One account per person or organisation.</strong> Creating several to work around a suspension
			is the one thing that will get all of them closed.
		</li>
		<li>
			<strong>Keep your keys yours.</strong> Reselling access, or handing a key to a group of people as
			a shared pool, turns your account into a service we did not agree to host. Build on the API as much
			as you like; just do not become a second teggrouter.
		</li>
		<li>
			<strong>Do not try to break the platform.</strong> Probing for holes, hammering the endpoint to
			see what falls over, or working around rate limits rather than asking us to raise them.
		</li>
		<li>
			<strong>Respect the upstream providers' terms.</strong> We resell their models; what they forbid,
			we cannot allow either.
		</li>
	</ul>

	<h2>What this page does not contain</h2>
	<p>
		A list of forbidden topics. We do not read your prompts to decide what you are allowed to think
		about, and we are not going to pretend a keyword list would make anyone safer. The limits above
		are about the platform, not about content.
	</p>
	<p>
		We do not archive prompts at all (see the <a href="/privacy">privacy policy</a>), so there is
		nothing of yours for us to read after the fact. A reported abuse is investigated from request
		metadata — model, tokens, timing, status — and from whatever the reporter supplies.
	</p>

	<h2>If something goes wrong</h2>
	<p>
		In most cases we will get in touch before doing anything. An account that is actively damaging
		the platform or other users may be suspended immediately; you will be told why, and you can
		reply. Remaining credits on a suspended account stay on the account.
	</p>
</LegalPage>
