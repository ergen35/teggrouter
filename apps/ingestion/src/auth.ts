import { timingSafeEqual } from 'node:crypto';

/**
 * `/litellm/usage` and `/litellm/alerts` share one bearer secret — `INGESTION_USAGE_TOKEN`,
 * the same value `custom_callbacks.py` reads from `.env.litellm`. Compared with
 * `timingSafeEqual` rather than `===`: a string comparison returns on the first mismatched
 * byte, and the difference in timing across many requests is a real, if slow, channel for
 * recovering the token one byte at a time.
 *
 * `timingSafeEqual` itself throws on a length mismatch rather than returning `false` — the
 * length check below happens first for exactly that reason. It is not itself timing-safe,
 * but the token's length is not a secret worth defending; only its bytes are.
 */
export function checkBearerToken(request: Request, expected: string): boolean {
	const header = request.headers.get('authorization');
	if (!header?.startsWith('Bearer ')) return false;

	const presented = Buffer.from(header.slice('Bearer '.length));
	const wanted = Buffer.from(expected);
	if (presented.length !== wanted.length) return false;

	return timingSafeEqual(presented, wanted);
}

/**
 * Reads a request body up to `maxBytes`, returning `null` if it would exceed that — checked
 * while streaming, not just against `content-length`, which a caller can omit or misstate.
 * Needed only on routes mounted with `{ parse: 'none' }`: Elysia's own body parser (which
 * `maxRequestBodySize` in `index.ts` governs) never runs on those, so nothing else enforces
 * a limit on them.
 */
export async function readBodyWithLimit(request: Request, maxBytes: number): Promise<string | null> {
	const contentLength = request.headers.get('content-length');
	if (contentLength && Number(contentLength) > maxBytes) return null;

	if (!request.body) return '';

	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;

	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > maxBytes) {
			await reader.cancel();
			return null;
		}
		chunks.push(value);
	}

	return Buffer.concat(chunks).toString('utf8');
}
