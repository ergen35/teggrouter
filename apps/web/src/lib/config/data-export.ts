/**
 * The cap on a GDPR export's request history.
 *
 * It lives here rather than in `admin-users.remote.ts` because a `.remote.ts` module may export
 * remote functions and nothing else, and the screen that offers the export has to name the cap
 * above the button. A limit stated in one place and enforced in another is a limit that drifts.
 *
 * Ten thousand rows is a large JSON file already; beyond it the export stops being something an
 * admin can attach to a ticket. The payload records whether the cap was reached, so a truncated
 * answer is never mistaken for a complete one.
 */
export const USAGE_EXPORT_LIMIT = 10_000;
