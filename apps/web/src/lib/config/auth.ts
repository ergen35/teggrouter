/**
 * Must match better-auth's `emailAndPassword.minPasswordLength`, which defaults to 8 and is
 * not overridden in `lib/server/auth.ts`. The constant exists so the sign-up form and the
 * change-password form cannot drift apart from each other, or from the server that will
 * reject what they accept.
 */
export const MIN_PASSWORD_LENGTH = 8;
