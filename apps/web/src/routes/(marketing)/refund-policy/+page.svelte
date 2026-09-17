<script lang="ts">
	import LegalPage from '#lib/components/legal/LegalPage.svelte';
</script>

<svelte:head>
	<title>Refund policy — teggrouter</title>
	<meta
		name="description"
		content="Credits bought on teggrouter are not refundable, for any reason."
	/>
</svelte:head>

<LegalPage title="Refund policy" updated="17 September 2026">
	<p>
		<strong>Credits are not refundable.</strong> Once a payment succeeds and credits reach your account,
		that money is not coming back — not in part, not as store credit, not on request.
	</p>

	<h2>This applies to every case</h2>
	<p>We have deliberately not written a list of exceptions, because there are none:</p>
	<ul>
		<li>Buying the wrong pack, or buying twice by mistake.</li>
		<li>Changing your mind, or never using the credits.</li>
		<li>Closing your account — any remaining balance is forfeited.</li>
		<li>A model you wanted becoming unavailable.</li>
		<li>The platform going into maintenance because our upstream provider is down.</li>
	</ul>

	<h2>Why it works this way</h2>
	<p>
		We buy capacity from an upstream provider as you spend, and that spend is not reversible on our
		side. Offering refunds would mean pricing the packs higher to cover them. We would rather keep
		the price low and say this plainly than bury a restocking fee in the terms.
	</p>
	<p>
		The practical consequence: <strong>start with the smallest pack.</strong> There is no discount for
		committing early and nothing to gain from buying more than you need right now.
	</p>

	<h2>What we will fix</h2>
	<p>
		If you were charged and the credits never arrived, that is a failed transaction rather than a
		refund, and we will sort it out. Open a <a href="/support">support ticket</a> with the payment reference.
	</p>
	<p>
		If your balance was debited for a request our own records show never reached a model, tell us
		and we will put the difference back as a credit adjustment.
	</p>
</LegalPage>
