import { randomUUID } from 'node:crypto';
import { z } from 'zod';

export type CreatedKey = {
	/** What we store and act on later. Not the secret. */
	litellmKeyId: string;
	/** The secret itself, returned exactly once and never persisted. */
	secret: string;
};

export type KeyDriver = {
	readonly name: 'litellm' | 'local';
	createKey(input: { userId: string; label: string }): Promise<CreatedKey>;
	revokeKey(litellmKeyId: string): Promise<void>;
};

/**
 * The identifier is **minted here and sent to LiteLLM**, not read back from its response.
 *
 * LiteLLM's `/key/generate` has returned the token under different names across versions
 * (`token`, then `token_id`), and `/key/delete` accepts either the secret — which we
 * deliberately never keep — or the alias. Choosing the alias ourselves removes both
 * problems: revocation has something stable to name, and an upgrade that renames a
 * response field cannot leave us holding a key we can no longer revoke.
 */
const mintKeyId = () => `tr_${randomUUID()}`;

/** Only the secret is read from the response, and that field has never moved. */
const generateResponse = z.object({ key: z.string().min(1) });

function litellmDriver(baseURL: string, adminKey: string): KeyDriver {
	async function call(path: string, body: unknown): Promise<unknown> {
		const response = await fetch(new URL(path, baseURL), {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				authorization: `Bearer ${adminKey}`
			},
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(10_000)
		});

		if (!response.ok) {
			// The body can contain the master key in an echoed request; only the status travels.
			throw new Error(`LiteLLM ${path} responded ${response.status}`);
		}

		return response.json();
	}

	return {
		name: 'litellm',

		async createKey({ userId, label }) {
			const litellmKeyId = mintKeyId();
			const payload = await call('/key/generate', {
				key_alias: litellmKeyId,
				user_id: userId,
				metadata: { label }
			});

			// Parsed rather than cast: a shape we do not recognise means we would store a key id
			// for a key whose secret we never showed, which is an account the user cannot use
			// and we cannot revoke.
			const { key } = generateResponse.parse(payload);
			return { litellmKeyId, secret: key };
		},

		async revokeKey(litellmKeyId) {
			await call('/key/delete', { key_aliases: [litellmKeyId] });
		}
	};
}

/**
 * Issues a key-shaped string that authenticates against nothing.
 *
 * Used wherever the gateway is not configured, so the create/copy/revoke path can be built
 * and tested before a proxy exists. The prefix is `sk-local-` rather than `sk-` so a
 * placeholder is never mistaken for a working credential — in a log, in a support ticket,
 * or in the user's own password manager. The page says the same thing in words.
 */
const localDriver: KeyDriver = {
	name: 'local',

	async createKey() {
		const secret = `sk-local-${randomUUID().replaceAll('-', '')}${randomUUID().replaceAll('-', '')}`;
		return { litellmKeyId: mintKeyId(), secret };
	},

	async revokeKey() {
		// Nothing to call. Revocation is real regardless: the row is marked revoked, which is
		// what every read in the app goes through.
	}
};

/** Same rule as payments and Google sign-in: the real driver appears when its credentials do. */
export function keyDriver(baseURL: string | undefined, adminKey: string | undefined): KeyDriver {
	return baseURL && adminKey ? litellmDriver(baseURL, adminKey) : localDriver;
}

/** The visible part of a secret, kept so a row can be told apart from its neighbours. */
export function keyPrefixOf(secret: string): string {
	return secret.slice(0, 12);
}
