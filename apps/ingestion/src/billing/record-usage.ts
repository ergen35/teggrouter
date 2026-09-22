import {
	billingPricing,
	desc,
	eq,
	litellmKeys,
	sql,
	user,
	userBilling,
	usageEvents
} from '@teggrouter/db';
import { NonRetriableError } from 'inngest';
import { billableTokens, creditsFor, isBilled, type EventData } from '@teggrouter/shared';
import type { Database } from '../db';

export type RecordUsageResult =
	| {
			outcome: 'recorded';
			usageEventId: bigint;
			userId: string;
			costCredits: string | null;
			/**
			 * Non-null only when this debit crossed the 90%-consumed line (§8.6) — both fields
			 * the `credit_balance.low` event needs, read from the same `RETURNING` that decided
			 * whether to raise it, never re-read afterwards.
			 */
			lowBalance: { balance: string; lastPurchaseCredits: string } | null;
			/** Human-actionable anomalies found along the way — never DB failures, which throw. */
			alerts: string[];
	  }
	| {
			/** `usage_events.request_id` already held this row — an Inngest retry or a
			 * reconciliation replay of a request the callback already delivered. Neither a debit
			 * nor an alert follows: the first delivery already produced both. */
			outcome: 'duplicate';
	  };

/**
 * The debit transaction (§3.4/§8.1bis), pure DB — no Telegram, no Inngest send. The caller
 * (`sync-usage-events`) dispatches `alerts` and decides whether to emit `credit_balance.low`;
 * keeping I/O out of this function is what lets it be exercised in a test against a
 * throwaway database with nothing else running.
 *
 * Steps run in this exact order, inside one transaction:
 *
 * 1. Resolve the billed account from `litellm_keys.user_id`, looked up by `key_alias` — the
 *    row is authoritative over `data.user_id`, which is only LiteLLM's own metadata and is
 *    `null` for any key minted before `/key/generate` was made to pass `user_id`.
 * 2. Confirm the account still exists. If not, `NonRetriableError` — retrying will not
 *    conjure a user, and the eventual `inngest/function.failed` is what raises this to a
 *    human (`alert-on-function-failure` names it "UNBILLED").
 * 3. Ensure a `user_billing` row exists (`ON CONFLICT DO NOTHING` — a safety net, not the
 *    row's real creation path).
 * 4. Read the pricing grid **inside this transaction**, not from a cache: a repricing must
 *    apply to the very next request, and `pricing_id` has to name the grid actually used.
 * 5. Insert `usage_events` with `ON CONFLICT (request_id) DO NOTHING RETURNING id` — the
 *    `RETURNING` is what decides whether anything below it runs at all.
 * 6. Debit, only if a cost was resolved, in the same statement that learns whether the
 *    balance crossed the low-balance threshold — computed in SQL against the post-update
 *    row, never re-read and recomputed in JS.
 * 7. Bump `litellm_keys.last_used_at`, monotonically.
 */
export async function recordUsage(
	db: Database,
	data: EventData<'requestCompleted'>
): Promise<RecordUsageResult> {
	return db.transaction(async (tx) => {
		const alerts: string[] = [];

		const [keyRow] = await tx
			.select({ id: litellmKeys.id, userId: litellmKeys.userId, revokedAt: litellmKeys.revokedAt })
			.from(litellmKeys)
			.where(eq(litellmKeys.litellmKeyId, data.key_alias))
			.limit(1);

		let resolvedUserId: string | null;
		let litellmKeyRowId: string | null = null;

		if (!keyRow) {
			// Unknown to us entirely — every key this platform hands out is written to
			// `litellm_keys` at mint time, so this means a key LiteLLM will honour has no
			// matching row here. `data.user_id` is the only attribution left, however thin.
			alerts.push(
				`Usage for unknown key_alias ${data.key_alias} (request ${data.request_id}) — no litellm_keys row. Billed to ${data.user_id ?? 'nobody'}.`
			);
			resolvedUserId = data.user_id;
		} else {
			litellmKeyRowId = keyRow.id;
			resolvedUserId = keyRow.userId;

			if (data.user_id && data.user_id !== keyRow.userId) {
				alerts.push(
					`Usage event for key ${data.key_alias} claims user ${data.user_id}, but the key belongs to ${keyRow.userId} (request ${data.request_id}). Billed to ${keyRow.userId}.`
				);
			}
			if (keyRow.revokedAt) {
				alerts.push(
					`Usage on revoked key ${data.key_alias} (request ${data.request_id}) — the inference happened, so it is still billed.`
				);
			}
		}

		if (!resolvedUserId) {
			throw new NonRetriableError(
				`No account could be resolved for request ${data.request_id} (key_alias ${data.key_alias})`
			);
		}

		const [userRow] = await tx.select({ id: user.id }).from(user).where(eq(user.id, resolvedUserId)).limit(1);
		if (!userRow) {
			throw new NonRetriableError(`User ${resolvedUserId} does not exist (request ${data.request_id})`);
		}

		await tx.insert(userBilling).values({ userId: resolvedUserId }).onConflictDoNothing();

		const [pricing] = await tx
			.select({ id: billingPricing.id, saleTiers: billingPricing.saleTiers })
			.from(billingPricing)
			.orderBy(desc(billingPricing.createdAt), desc(billingPricing.id))
			.limit(1);

		const billable = isBilled(data.status);
		let tokens: number | null = null;
		let costCredits: string | null = null;

		if (data.usage) {
			const basis = billableTokens({
				inputTokens: data.usage.input_tokens,
				outputTokens: data.usage.output_tokens,
				totalTokens: data.usage.total_tokens,
				toolUsage: data.usage.tool_usage.map((t) => ({ totalTokens: t.total_tokens }))
			});
			tokens = basis.tokens;

			if (basis.divergence) {
				alerts.push(
					`Token divergence on ${data.model} (request ${data.request_id}): provider reported ${basis.divergence.reported}, computed ${basis.divergence.computed}. Billed on the computed figure.`
				);
			}

			if (billable) {
				costCredits = pricing ? creditsFor(tokens, pricing.saleTiers) : null;
				if (costCredits === null) {
					alerts.push(
						`Unpriced request: ${tokens} tokens on ${data.model} (request ${data.request_id}) resolved to no sale tier. Nothing was debited.`
					);
				}
			}
		} else if (billable) {
			alerts.push(
				`Billable request ${data.request_id} (${data.model}, status ${data.status}) arrived with no usage block. Nothing was debited.`
			);
		}

		const [inserted] = await tx
			.insert(usageEvents)
			.values({
				userId: resolvedUserId,
				litellmKeyId: litellmKeyRowId,
				model: data.model,
				promptTokens: data.usage?.input_tokens ?? null,
				completionTokens: data.usage?.output_tokens ?? null,
				totalTokens: tokens,
				costCredits,
				latencyMs: data.latency_ms,
				ttftMs: data.ttft_ms,
				status: data.status,
				requestId: data.request_id,
				pricingId: pricing?.id ?? null,
				createdAt: new Date(data.started_at)
			})
			.onConflictDoNothing({ target: usageEvents.requestId })
			.returning({ id: usageEvents.id });

		if (!inserted) {
			// A row already existed for this request_id — the first delivery already debited
			// (or correctly chose not to) and already raised whatever alerts applied. Raising
			// them again here would be noise for every retried or reconciled request.
			return { outcome: 'duplicate' };
		}

		let lowBalance: { balance: string; lastPurchaseCredits: string } | null = null;

		if (costCredits !== null) {
			const [billingRow] = await tx
				.update(userBilling)
				.set({ balance: sql`${userBilling.balance} - ${costCredits}`, updatedAt: new Date() })
				.where(eq(userBilling.userId, resolvedUserId))
				.returning({
					balance: userBilling.balance,
					lastPurchaseCredits: userBilling.lastPurchaseCredits,
					shouldAlert: sql<boolean>`${userBilling.lastPurchaseCredits} is not null and ${userBilling.balance} <= ${userBilling.lastPurchaseCredits} * 0.1`
				});

			if (billingRow?.shouldAlert && billingRow.lastPurchaseCredits !== null) {
				lowBalance = { balance: billingRow.balance, lastPurchaseCredits: billingRow.lastPurchaseCredits };
			}
		}

		if (litellmKeyRowId) {
			await tx
				.update(litellmKeys)
				.set({
					lastUsedAt: sql`greatest(coalesce(${litellmKeys.lastUsedAt}, to_timestamp(0)), ${data.started_at}::timestamptz)`
				})
				.where(eq(litellmKeys.id, litellmKeyRowId));
		}

		return {
			outcome: 'recorded',
			usageEventId: inserted.id,
			userId: resolvedUserId,
			costCredits,
			lowBalance,
			alerts
		};
	});
}
