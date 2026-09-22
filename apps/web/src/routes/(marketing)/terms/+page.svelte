<script lang="ts">
	import LegalPage from '#lib/components/legal/LegalPage.svelte';
</script>

<svelte:head>
	<title>Terms of service — teggrouter</title>
	<meta
		name="description"
		content="The terms on which teggrouter provides API access to AI models."
	/>
</svelte:head>

<LegalPage title="Terms of service" updated="17 September 2026">
	<p>
		These terms apply when you use teggrouter. They are written to be read, so the important parts
		are not hidden in a paragraph about headings and severability.
	</p>

	<h2>What the service is</h2>
	<p>
		teggrouter resells access to AI models made by other companies, through one API that speaks the
		OpenAI protocol. We do not make the models. We route your request to a provider, return the
		answer, and charge your credit balance against the teggrouter tier grid in force for that
		request's total tokens — never an amount reported by the provider or any other third party.
	</p>

	<h2>Credits and payment</h2>
	<ul>
		<li>Credits are prepaid. You buy a pack, you spend it on requests.</li>
		<li>Credits do not expire while your account is open.</li>
		<li>
			<strong>Credits are not refundable</strong>, in any circumstance — see the
			<a href="/refund-policy">refund policy</a>.
		</li>
		<li>
			<strong>Prices can change, and a change applies to credits you already hold</strong> — your balance
			is not locked to the rate it was bought at. When a price actually changes, every affected account
			is notified; there is no grandfathering.
		</li>
		<li>Payments are handled by DodoPayments. We never see your card details.</li>
	</ul>

	<h2>What we do not promise</h2>
	<p>
		<strong>There is no uptime guarantee and no service level agreement.</strong> We depend on a single
		upstream provider with no fallback: if it goes down, teggrouter goes into maintenance and your requests
		fail until it returns. We publish measured availability per model so you can see the real record rather
		than a promise.
	</p>
	<p>
		We do not promise that a particular model stays available. Providers retire models, and when
		that happens the model leaves our catalogue too.
	</p>
	<p>
		The service is provided as it is. We are not liable for what you build with it, for output a
		model produces, or for losses that follow from the service being unavailable. Where liability
		cannot be excluded, it is limited to what you paid us in the previous three months.
	</p>

	<h2>Your side</h2>
	<ul>
		<li>Keep your API keys secret. Usage on your key is billed to you.</li>
		<li>Use the service within the <a href="/fair-use-policy">fair use policy</a>.</li>
		<li>You are responsible for what you send and for what you do with what comes back.</li>
	</ul>

	<h2>Suspension and closure</h2>
	<p>
		We can suspend an account that breaks the fair use policy. You will be told why and you can
		reply. You can close your own account at any time from settings; remaining credits are forfeited
		when you do.
	</p>

	<h2>Changes to these terms</h2>
	<p>
		If we change something that affects you materially, you will see it in the platform before it
		takes effect. Continuing to use the service after that is acceptance.
	</p>

	<h2>Jurisdiction</h2>
	<p>
		teggrouter operates as an international service and does not designate a single country's courts
		or law. Where your local consumer law grants stronger rights than these terms, those rights
		apply.
	</p>
</LegalPage>
