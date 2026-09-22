import { desc, providerModelSnapshots } from '@teggrouter/db';
import { z } from 'zod';
import type { Database } from '../../db';
import type { Drivers } from '../../drivers';
import type { Env } from '../../env';
import { log } from '../../log';
import type { InngestClient } from '../client';
import { logRunContext } from '../logging';

const providerModel = z.object({ id: z.string().min(1), capabilities: z.array(z.string()).optional() });

/**
 * Accepts either an OpenAI-style envelope (`{ data: [...] }`) or a bare array — the provider's
 * exact response shape was never pinned down in writing (§3.6: added mid-Phase-2 after the
 * owner found the endpoint live, not from documentation), so both are handled rather than
 * guessed at once and left brittle. Items that fail to parse are skipped and counted, never
 * thrown on: one malformed entry must not blind the whole catalogue check.
 */
const providerModelsEnvelope = z.union([z.object({ data: z.array(z.unknown()) }).transform((v) => v.data), z.array(z.unknown())]);

async function fetchProviderModelIds(env: Env): Promise<{ ids: string[]; skipped: number }> {
	const response = await fetch(new URL('/models', env.PROVIDER_API_BASE), {
		headers: env.PROVIDER_API_KEY ? { authorization: `Bearer ${env.PROVIDER_API_KEY}` } : {},
		signal: AbortSignal.timeout(15_000)
	});

	if (!response.ok) throw new Error(`Provider /models responded ${response.status}`);

	const envelope = providerModelsEnvelope.safeParse(await response.json());
	if (!envelope.success) throw new Error('Provider /models response did not match either known shape');

	const ids: string[] = [];
	let skipped = 0;

	for (const entry of envelope.data) {
		const parsed = providerModel.safeParse(entry);
		if (!parsed.success) {
			skipped++;
			continue;
		}
		// The text models this document sells — not the image/video/tts/stt/embedding
		// entries the same endpoint also lists (§3.6).
		if (parsed.data.capabilities?.includes('responses')) ids.push(parsed.data.id);
	}

	return { ids: [...new Set(ids)].sort(), skipped };
}

/**
 * Writes a snapshot every tick rather than only on change — the volume is tiny (~120 rows a
 * year at this cadence) and an unbroken series is simpler to read than one with gaps to
 * explain. Never touches `models`: a real new model is still a human decision (family, doc,
 * price), this function only ever names what changed.
 */
export function createCheckProviderCatalogue(client: InngestClient, db: Database, env: Env, drivers: Drivers) {
	return client.createFunction(
		{ id: 'check-provider-catalogue', retries: 2, triggers: [{ cron: '0 0 */3 * *' }] },
		async ({ runId, attempt }) => {
			logRunContext('check-provider-catalogue', runId, attempt);

			if (!env.PROVIDER_API_BASE) {
				log.info('check_provider_catalogue_unconfigured', {});
				return;
			}

			let ids: string[];
			let skipped: number;
			try {
				({ ids, skipped } = await fetchProviderModelIds(env));
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				log.error('check_provider_catalogue_fetch_failed', { error: message });
				await drivers.telegram.send(`Provider catalogue check failed: ${message}`);
				return;
			}

			if (skipped > 0) log.error('check_provider_catalogue_entries_skipped', { skipped });

			const [previous] = await db
				.select({ modelIds: providerModelSnapshots.modelIds })
				.from(providerModelSnapshots)
				.orderBy(desc(providerModelSnapshots.checkedAt))
				.limit(1);

			await db.insert(providerModelSnapshots).values({ modelIds: ids });

			if (!previous) {
				log.info('check_provider_catalogue_first_snapshot', { count: ids.length });
				return;
			}

			const previousSet = new Set(previous.modelIds);
			const currentSet = new Set(ids);
			const added = ids.filter((id) => !previousSet.has(id));
			const removed = previous.modelIds.filter((id) => !currentSet.has(id));

			if (added.length === 0 && removed.length === 0) return;

			const parts: string[] = [];
			if (added.length > 0) parts.push(`added: ${added.join(', ')}`);
			if (removed.length > 0) parts.push(`removed: ${removed.join(', ')}`);

			log.info('provider_catalogue_changed', { added, removed });
			await drivers.telegram.send(`Provider catalogue changed — ${parts.join('; ')}`);
		}
	);
}
