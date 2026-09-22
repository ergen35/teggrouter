<script lang="ts">
	import LegalPage from '#lib/components/legal/LegalPage.svelte';
</script>

<svelte:head>
	<title>Privacy policy — teggrouter</title>
	<meta
		name="description"
		content="What teggrouter stores, for how long, and what it never does with your prompts."
	/>
</svelte:head>

<LegalPage title="Privacy policy and legal notice" updated="17 September 2026">
	<p>
		<strong
			>We do not store your prompts or the responses to them, anywhere, and we never train on them.</strong
		> There is no database row, no log line, no object storage bucket holding what you sent or what came
		back — nothing here to opt out of, because nothing here is written. Running a request still means
		sending your prompt to whoever serves that model, which is the service itself; what that provider
		does with it on their own side is covered by their own policy, not this one.
	</p>

	<h2>What we store</h2>
	<ul>
		<li>
			<strong>Your account.</strong> Email address, display name, and — if you signed in with Google —
			the identifier Google gives us. Passwords are stored only as a hash.
		</li>
		<li>
			<strong>Your billing.</strong> Which packs you bought, when, and your credit balance. Card details
			never reach us; they go to DodoPayments, our payment processor.
		</li>
		<li>
			<strong>Your usage.</strong> One record per request: which model, how many tokens, how long it took,
			whether it succeeded, and what it cost. No prompt or response content — that record does not exist,
			described above.
		</li>
		<li><strong>Support tickets</strong> and anything you attach to them, because you chose to.</li>
	</ul>

	<h2>How long we keep it</h2>
	<p>
		There is no prompt or response content to have a retention window: nothing is written, so there
		is nothing to delete on a schedule. A reported abuse or a support case is investigated from the
		usage record above — model, tokens, timing, status — and from whatever the reporter supplies,
		never from content we held onto for that purpose.
	</p>
	<p>
		Account, billing and usage records are kept while the account exists, and billing records are
		kept afterwards where accounting obligations require it.
	</p>

	<h2>Who else sees it</h2>
	<ul>
		<li>
			<strong>The model provider.</strong> Running a request means sending your prompt to whoever serves
			that model. That is the service.
		</li>
		<li><strong>DodoPayments</strong>, to take the payment.</li>
		<li>
			<strong>Our staff</strong>, when you open a support ticket. A moderator can see the profile,
			balance and usage of the person whose ticket is open, and nothing else.
		</li>
	</ul>
	<p>We do not sell anything to anyone, and there is no advertising on this platform.</p>

	<h2>Your rights</h2>
	<ul>
		<li>
			<strong>Deletion.</strong> Delete your account yourself from settings. Your API keys stop working
			immediately and remaining credits are forfeited — there are no refunds.
		</li>
		<li>
			<strong>Export.</strong> Ask through a support ticket and we will send you your profile, purchase
			history and usage as a file. This is handled by a person, not a button.
		</li>
		<li><strong>Correction.</strong> Change your details in settings, or ask us.</li>
		<li>
			<strong>Marketing email.</strong> Off unless you asked for it, and switchable from settings at any
			time. Transactional email — purchase confirmations, low balance — is part of the service and is
			not covered by that switch.
		</li>
	</ul>

	<h2>Jurisdiction</h2>
	<p>
		teggrouter operates as an international service and does not designate a single country's courts
		or law. Where your local law grants you stronger rights than this page describes, those rights
		apply.
	</p>

	<h2>Contact</h2>
	<p>Open a <a href="/support">support ticket</a>. Anything on this page is answered there.</p>
</LegalPage>
