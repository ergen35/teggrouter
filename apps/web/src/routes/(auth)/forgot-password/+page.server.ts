import { mailDriverName } from '#lib/server/auth';
import type { PageServerLoad } from './$types';

/**
 * No guard. The page is public by definition, and a signed-in visitor is deliberately not
 * redirected away — someone signed in on one device and locked out on another belongs here.
 */
export const load: PageServerLoad = async () => ({
	// Same rule as /credits/buy and /api-keys: a page whose mail goes to a file on the server
	// says so, rather than leaving someone waiting for a message that was never sent.
	mailDriver: mailDriverName
});
