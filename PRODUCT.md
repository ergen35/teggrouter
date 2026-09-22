# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Primary: developers who already use AI coding tools.** Cursor, Codex, Zed, Continue, Cline. They are at their editor, mid-task, and want the models they already use at a lower bill. They are technically fluent — hand them a base URL and an API key and they know what to do. They are not evaluating a chat product; there is no web chat and none is planned.

**Secondary: internal staff.** One admin and a small number of moderators who answer support tickets and curate the model catalogue from the same web app.

## Product Purpose

teggrouter resells access to AI models — Claude, GPT and others — through a single OpenAI-compatible API at `api.teggrouter.com`, priced below the official providers.

The web app is not where the product is used. It is where an account is created, credits are bought, API keys are issued, usage is reviewed, and support happens. Success looks like a developer pasting a base URL into their editor and never needing to come back except to top up.

## Positioning

Billing is priced by tier, computed locally — never per token, never a pass-through of a provider-reported amount. Every request is billed on its total tokens (input plus output, tool calls included) against a published grid of tiers: a request under 10,000 tokens costs one fixed price, one between 10,000 and 100,000 costs another, and a request over 100,000 costs a third. There is no field to read off the provider for "what this cost" — the number is ours, published, and the same for every request that lands in a tier.

The tier is the pitch: a 90,000-token agentic request costs exactly what a 15,000-token one costs, the opposite of per-token pricing, where a large context is punished. That is a real advantage for agentic tools that spend big contexts, and a real limit stated plainly: the floor price of any request makes teggrouter structurally uncompetitive for inline, per-keystroke completion — the integration guides steer toward agentic tools accordingly.

Margin is kept under 50%, often less, by policy rather than maximized, and it is visible where it is set: an admin can retune the sale grid at any time, and when a tier's price actually changes, every affected account is notified — no grandfathering a reprice onto credits already held.

## Operating Context

- The product is consumed from a code editor, not from this site.
- A first session is: buy a pack, create a key, paste a base URL and key into the editor's settings, work.
- Return visits are short and transactional — check the balance, top up, review usage, open a ticket.
- Prepaid only. No subscription, no monthly commitment, no invoicing cycle.
- Staff work the support inbox inside the same app; new tickets reach them on Telegram.

## Capabilities and Constraints

- Credits are prepaid and divisible — a request in the cheapest tier costs 3.5 credits. Stored as exact decimals, never floats.
- Three packs: $25 to 8,000 credits, $60 to 20,000, $100 to 34,000 — 320 / 333 / 340 credits per dollar. That rate is published (it must keep increasing with pack size, and does); the tier grid, not a single per-token number, is still what decides what a request costs.
- **No refunds, for any reason.** Deleting an account forfeits any remaining credits.
- Single upstream provider, no fallback. If it goes down the platform goes to maintenance. Accepted consequence.
- **Usage is metered live.** The proxy meters total tokens per request; the request is billed against whichever tier grid is in force at the time (an admin-tunable, append-only pricing history at `/admin/billing`). A successful request that gets truncated (`incomplete`) is billed exactly like a completed one.
- Payments run through DodoPayments, used strictly as a card processor — it holds no credit or usage logic.
- **Prompts and responses are never logged or stored anywhere in the pipeline** — not by the proxy, not by teggrouter. There is nothing to delete after a retention window because nothing is ever written; the proxy runs with message logging off. Abuse investigation works from request metadata (user, model, tokens, timestamp, status) and from whatever a reporter supplies, never from retained content.
- GDPR: self-service account deletion; data export on request through a support ticket, handled manually by staff.
- Three roles — user, moderator, admin. Moderators answer tickets and escalate abuse to an admin; they cannot ban.
- Interface language is English. The planning document is French; the product is not.
- Provisioned: the upstream AI provider (a real account, live-measured against the pinned proxy image) and Inngest (self-hosted, dev mode locally). Not yet provisioned: DodoPayments, R2, Resend, Telegram — local file/console drivers stand in until the owner supplies real accounts.

## Brand Commitments

- The name is **teggrouter** — lowercase, one word, always.
- No logo exists. A typographic logotype is to be made. No invented symbol or abstract mark.
- Binding visual constraint set by the owner: cool neutrals, a single deep blue accent, Public Sans with JetBrains Mono, both light and dark themes shipped. Recorded as given; surface work owns the rest.
- Copy is plain and specific. No marketing inflation, no invented superlatives, none of "unlock", "supercharge", "effortless", "seamless". The owner's brief: simple interfaces, comprehensive, without weird text.

## Evidence on Hand

**The product is pre-launch. There are no users, no revenue, and no operating history.**

None of the following exists, and none of it may be fabricated anywhere in the product:

- customer testimonials, customer logos, or user counts
- measured uptime, latency, or throughput figures
- benchmarks, or price comparisons against named competitors
- press mentions, funding, team size, or "trusted by" claims
- case studies or usage statistics

What is real: the three pack prices, the model catalogue and health data once seeded from the live proxy, and the legal position (international jurisdiction, no country named). Legal pages will be drafted but not reviewed by counsel, and must carry that notice visibly until they are.

## Product Principles

1. **The meter is not ours.** Never present a computed cost as authoritative. Show what the provider reported, or show nothing.
2. **Say the unpleasant part plainly.** No refunds, credits forfeited on deletion, one provider with no fallback — these belong where the decision is made, not buried in a policy page.
3. **The editor is the real surface.** Every screen here exists to get someone back to their editor faster.
4. **Nothing claimed that cannot be shown.** Pre-launch means empty states stay honest rather than being decorated with fictional numbers.
5. **Staff see only what the ticket justifies.** A moderator reads one user's profile because a ticket is open — never a directory.

## Accessibility & Inclusion

WCAG 2.2 AA across the application. `@storybook/addon-a11y` runs as a failing check rather than a warning. Full keyboard operation, visible focus, 44px minimum touch targets, and contrast validated in both themes.
