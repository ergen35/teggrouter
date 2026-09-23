/**
 * A workaround, not a design choice.
 *
 * `@teggrouter/db` and `@teggrouter/shared` are both linked with Bun's `file:` protocol, and
 * `packages/db` is itself linked into `apps/web` and `apps/ingestion` the same way — a nested
 * `file:` link. Measured this session: `bun install` run from a consumer (`apps/web`) fails
 * to resolve the nested link, because the two path strings that reach the same directory
 * differ ("file:../../packages/shared" from `apps/web`, "file:../shared" from `packages/db`):
 *
 *   error: Could not find package.json for "file:../../packages/shared" dependency "@teggrouter/shared"
 *   error: @teggrouter/shared@file:../shared failed to resolve
 *
 * `packages/db` installed alone, and `packages/shared` installed alone, both work — it is
 * only the three-package chain that breaks. The fix is to stop asking Bun to resolve the
 * nested link at all: a plain relative import bypasses package resolution entirely, and
 * Node/Bun still resolve `zod`/`decimal.js` correctly from inside `packages/shared/src/*`
 * because module resolution walks up from the file being imported, not from the importer.
 *
 * ⚠️ This is also what makes the package incompatible with `bun install --linker=isolated`:
 * isolated linking relocates the package into a content-addressed `.bun/` store where the
 * relative path below points at nothing, and the failure shows up only at runtime
 * (`Cannot find module '../../shared/src/index'`) — not at install and not at build. The
 * default hoisted linker works precisely because the per-file symlinks make `realpath` land
 * back in `packages/db/src`. Measured while removing the Dockerfile symlink workaround.
 *
 * Every other file in this package imports shared's exports from here, so the relative path
 * and its explanation live in exactly one place.
 */
export * from '../../shared/src/index';
