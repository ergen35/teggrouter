/**
 * The closed sets of values the platform uses, as `as const` tuples with their unions
 * derived from them.
 *
 * Deliberately not Postgres enums. An enum is a schema object: adding a value is a
 * migration, removing one is a rewrite, and the list ends up living in two places that
 * drift. Our columns are `text` with a `CHECK` whose value list is generated from the
 * tuples below (`oneOf()` in `@teggrouter/db`), so the tuple is the single source and the
 * constraint follows it.
 *
 * Nothing here is server-only, so this module is safe to import in a browser bundle.
 */

/* -------------------------------------------------------------------------- */
/* Models                                                                      */
/* -------------------------------------------------------------------------- */

/** The five families teggrouter sells (§1). `models.family` is checked against this. */
export const MODEL_FAMILIES = ['claude', 'gpt', 'qwen', 'deepseek', 'glm'] as const;
export type ModelFamily = (typeof MODEL_FAMILIES)[number];

export const FAMILY_LABELS: Record<ModelFamily, string> = {
	claude: 'Claude',
	gpt: 'GPT',
	qwen: 'Qwen',
	deepseek: 'DeepSeek',
	glm: 'GLM'
};

/**
 * The three API surfaces the proxy exposes (§8.1). The tools we target do not speak the
 * same one: Codex speaks Responses, Cursor/Zed/Continue/Cline speak Chat Completions, and
 * Claude-native clients expect Messages.
 */
export const API_SURFACES = ['chat_completions', 'responses', 'messages'] as const;
export type ApiSurface = (typeof API_SURFACES)[number];

/** Appended to `API_BASE_URL`, which already ends in `/v1`. */
export const API_SURFACE_PATHS: Record<ApiSurface, string> = {
	chat_completions: '/chat/completions',
	responses: '/responses',
	messages: '/messages'
};

export const API_SURFACE_LABELS: Record<ApiSurface, string> = {
	chat_completions: 'Chat Completions',
	responses: 'Responses',
	messages: 'Messages'
};

/**
 * The protocol each family's own vendor speaks — what "native" means on a model's
 * Integration tab. LiteLLM translates between all three, so a model is reachable on any
 * surface it lists in `api_surfaces`; this only says which one costs no translation.
 */
export const FAMILY_NATIVE_SURFACE: Record<ModelFamily, ApiSurface> = {
	claude: 'messages',
	gpt: 'responses',
	qwen: 'chat_completions',
	deepseek: 'chat_completions',
	glm: 'chat_completions'
};

/* -------------------------------------------------------------------------- */
/* Usage                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * The outcome of one request, as `usage_events.status` stores it.
 *
 * One vocabulary everywhere — database, events, UI. The provider says `completed`; the
 * LiteLLM hook maps that to `success` at the edge so nothing downstream has to translate.
 */
export const USAGE_STATUSES = ['success', 'incomplete', 'error', 'timeout'] as const;
export type UsageStatus = (typeof USAGE_STATUSES)[number];

/**
 * The statuses that are debited and that count as "the model answered" for uptime.
 *
 * `incomplete` is in here on purpose (§8.1bis): the request ran, tokens were spent, and the
 * provider bills it. It happens whenever a tool caps `max_output_tokens`, which is often.
 * Not charging for it would be inference served for free that nothing reports.
 */
export const BILLED_STATUSES = ['success', 'incomplete'] as const;
export type BilledStatus = (typeof BILLED_STATUSES)[number];

/** True for a status that must be priced and debited. */
export const isBilled = (status: UsageStatus): status is BilledStatus =>
	(BILLED_STATUSES as readonly string[]).includes(status);

/* -------------------------------------------------------------------------- */
/* Credits                                                                     */
/* -------------------------------------------------------------------------- */

/** `credit_adjustments.label` — shown to the user as the reason a balance moved. */
export const ADJUSTMENT_LABELS = ['gift', 'bonus', 'reconciliation', 'correction'] as const;
export type AdjustmentLabel = (typeof ADJUSTMENT_LABELS)[number];

export const ADJUSTMENT_LABEL_TEXT: Record<AdjustmentLabel, string> = {
	gift: 'Gift',
	bonus: 'Bonus',
	reconciliation: 'Reconciliation',
	correction: 'Correction'
};

/** `credit_purchases.status`. */
export const PURCHASE_STATUSES = ['pending', 'succeeded', 'failed'] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];

/** `packs` ids — the three prepaid packs are the entire price list. */
export const PACK_IDS = ['starter', 'standard', 'scale'] as const;
export type PackId = (typeof PACK_IDS)[number];

/* -------------------------------------------------------------------------- */
/* Support                                                                     */
/* -------------------------------------------------------------------------- */

export const TICKET_STATUSES = ['open', 'pending', 'closed'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const MESSAGE_AUTHOR_TYPES = ['user', 'staff'] as const;
export type MessageAuthorType = (typeof MESSAGE_AUTHOR_TYPES)[number];

/* -------------------------------------------------------------------------- */
/* Notifications                                                               */
/* -------------------------------------------------------------------------- */

export const NOTIFICATION_TYPES = [
	'credit_adjustment',
	'purchase_confirmation',
	'announcement'
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Global banner/popup, as opposed to a per-user notification (§8.13). */
export const SYSTEM_MESSAGE_KINDS = ['banner', 'popup'] as const;
export type SystemMessageKind = (typeof SYSTEM_MESSAGE_KINDS)[number];

export const SYSTEM_MESSAGE_VARIANTS = ['info', 'warning', 'critical'] as const;
export type SystemMessageVariant = (typeof SYSTEM_MESSAGE_VARIANTS)[number];

/* -------------------------------------------------------------------------- */
/* Keys                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * The alias we give a LiteLLM virtual key, and the value the usage callback sends back so
 * a request can be traced to `litellm_keys.litellm_key_id`. Distinct from the secret,
 * which is `sk-tgr_…`, shown once and never stored.
 */
export const KEY_ALIAS_PATTERN = /^tr_[0-9a-f-]{36}$/;
