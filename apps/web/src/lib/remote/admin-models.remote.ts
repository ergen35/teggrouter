import { error } from '@sveltejs/kit';
import { command, form, query } from '$app/server';
import { API_BASE_URL } from '$app/env/public';
import { z } from 'zod';
// Operators come from the package, not from `drizzle-orm`: two copies exist and their types
// do not accept each other's columns.
import {
	and,
	asc,
	eq,
	gte,
	inArray,
	models,
	modelDocs,
	sql,
	usageEvents,
	user
} from '@teggrouter/db';
import { API_SURFACES, BILLED_STATUSES, MODEL_FAMILIES } from '@teggrouter/shared';
import { db } from '#lib/server/db';
import { requireAdminActor, requireStaffActor } from '#lib/server/admin-guards';
import { renderModelDoc } from '#lib/server/content/render-model-doc';

/*
 * Nothing below is exported except the seven remote functions and the three types. A
 * `.remote.ts` module may export remote functions and nothing else: an `export const
 * slugSchema = …` is served without complaint by `bun run dev` and refused by the production
 * build with "all exports from this file must be remote functions". `export type` survives
 * because it is erased before the build ever looks.
 *
 * §6.2 draws the line this module enforces: the catalogue is readable by both staff roles and
 * writable by `admin` alone. Reads call `requireStaffActor()`, every write calls
 * `requireAdminActor()`, and the page's own role check decides only what gets drawn.
 */

const slugSchema = z.string().trim().min(1).max(120);

/** The same window as the public catalogue, so the two figures cannot disagree. */
const WINDOW_DAYS = 30;
const windowStart = () => new Date(Date.now() - WINDOW_DAYS * 24 * 3_600_000);

const contentMdSchema = z
	.string()
	.trim()
	.min(20, 'Write at least a sentence. To take a model off the public site, deactivate it instead.')
	.max(20_000, 'Keep a description under 20,000 characters.');

/** Deliberately laxer than `contentMdSchema`: a half-typed draft still has to preview. */
const previewMdSchema = z.string().max(20_000);

const pricingNoteSchema = z
	.string()
	.trim()
	.max(240, 'Keep the note under 240 characters — it has to fit a table cell.');

const HTTP_URL = /^https?:\/\//i;

const referenceLinkSchema = z.object({
	label: z
		.string()
		.trim()
		.min(1, 'Give the link a label — a bare URL tells a reader nothing.')
		.max(80, 'Keep a label under 80 characters.'),
	url: z
		.string()
		.trim()
		.max(500, 'Keep a link under 500 characters.')
		.refine((value) => {
			// Both checks matter: `new URL()` accepts `javascript:alert(1)` as a valid URL, and
			// the protocol test alone accepts `https://` with nothing after it.
			if (!HTTP_URL.test(value)) return false;
			try {
				new URL(value);
				return true;
			} catch {
				return false;
			}
		}, 'Paste the full address, starting with https://. Anything else is refused.')
});

/**
 * The read side, deliberately laxer than the write side above: a row written before this form
 * existed still has to show rather than vanish. The protocol check lives on the write path,
 * which is why the component renders a stored URL as an input value and never as a link.
 */
const storedLinksSchema = z.array(z.object({ label: z.string(), url: z.string() }));

function readReferenceDocs(value: unknown): { links: ReferenceLink[]; unreadable: string | null } {
	if (value === null || value === undefined) return { links: [], unreadable: null };

	const parsed = storedLinksSchema.safeParse(value);
	if (parsed.success) return { links: parsed.data, unreadable: null };

	// Shown rather than dropped: saving this form overwrites the column outright, and silently
	// discarding a shape we did not expect is how an editor loses data they never saw.
	return { links: [], unreadable: JSON.stringify(value, null, 2) };
}

/**
 * The outline an editor faces the first time a model is described.
 *
 * A module-private function rather than the `lib/content/model-doc-template.md` the spec names:
 * `vite.config.ts` registers `.md` as a Svelte component extension, so a template file under
 * `src/lib` compiles to a component, and reading it back as text would need `?raw` plus the
 * `vite/client` ambient types — neither of which this project has anywhere.
 *
 * The italic lines are written to look unfinished on purpose. One that survives to the public
 * page reads as a placeholder, which somebody will report; prose that reads as finished while
 * saying nothing does not get reported.
 */
function modelDocTemplate(model: { displayName: string; slug: string }): string {
	return `## Overview

_Replace this line: one or two sentences on what ${model.displayName} is for, and when to reach
for it rather than for something else._

Point your editor at \`${API_BASE_URL}\` and set the model to \`${model.slug}\`.

## Recommended parameters

_Replace this line: the settings that matter for this model, and the ones to leave at the
provider default._

## Prompting notes

_Replace this line: what this model does well and badly in a coding session — long files, tool
calls, diffs, refusals._

## Known limits

Availability follows the upstream provider. When it degrades, requests fail rather than routing
to another model.

_Add anything else a user would be surprised by: context truncation, unsupported parameters,
rate limits._
`;
}

export type ReferenceLink = { label: string; url: string };

export type AdminModelRow = {
	slug: string;
	displayName: string;
	provider: string;
	litellmModelName: string;
	contextLength: number | null;
	sortOrder: number;
	isActive: boolean;
	/** Working right now, set by hand — distinct from `isActive` (§7.3, schema/models.ts). */
	isAvailable: boolean;
	/** Whether a `model_docs` row exists — an undescribed model is an editorial gap. */
	hasDoc: boolean;
	/** Availability over the last 30 days, or null when nothing has been sampled. */
	uptime: number | null;
	samples: number;
};

export type ModelEditorState = {
	slug: string;
	displayName: string;
	provider: string;
	litellmModelName: string;
	contextLength: number | null;
	docUrl: string | null;
	isActive: boolean;
	isAvailable: boolean;
	family: string;
	apiSurfaces: string[];
	sortOrder: number;
	pricingNote: string | null;
	referenceDocs: { links: ReferenceLink[]; unreadable: string | null };
	doc: {
		/** The stored markdown, or the writing template when no row exists yet. */
		contentMd: string;
		/** Rendered from `contentMd` here, so the first paint of the preview costs no round trip. */
		html: string;
		isTemplate: boolean;
		updatedAt: Date | null;
		updatedByEmail: string | null;
	};
};

/**
 * The catalogue as staff sees it: every model, including the ones the public list hides.
 *
 * Readable by a moderator (§6.2). The availability figure is aggregated from `usage_events` —
 * the same window and the same `BILLED_STATUSES` definition of "answered" that the public
 * catalogue uses (§8.1ter), so the two screens cannot report one ratio two ways.
 */
export const listAdminModels = query(async (): Promise<AdminModelRow[]> => {
	requireStaffActor();

	const rows = await db
		.select({
			slug: models.slug,
			displayName: models.displayName,
			provider: models.provider,
			litellmModelName: models.litellmModelName,
			contextLength: models.contextLength,
			sortOrder: models.sortOrder,
			isActive: models.isActive,
			isAvailable: models.isAvailable,
			hasDoc: sql<boolean>`${modelDocs.modelSlug} is not null`,
			samples: sql<number>`count(${usageEvents.id})::int`,
			answered: sql<number>`count(*) filter (where ${inArray(usageEvents.status, BILLED_STATUSES)})::int`
		})
		.from(models)
		// 1:1 on the primary key, so it cannot fan the usage-events aggregate out.
		.leftJoin(modelDocs, eq(modelDocs.modelSlug, models.slug))
		.leftJoin(
			usageEvents,
			and(eq(usageEvents.model, models.litellmModelName), gte(usageEvents.createdAt, windowStart()))
		)
		// No `isActive` filter: the models the public list hides are the point of this screen.
		.groupBy(models.slug, modelDocs.modelSlug)
		.orderBy(asc(models.sortOrder), asc(models.slug));

	return rows.map(({ samples, answered, ...model }) => ({
		...model,
		// Null rather than 100% when nothing was measured: an unmeasured model is not a perfect
		// one, and the public catalogue draws the same distinction.
		uptime: samples > 0 ? answered / samples : null,
		samples
	}));
});

/** Everything the edit page shows, in one round trip. Admin only. */
export const getModelEditor = query(slugSchema, async (slug): Promise<ModelEditorState> => {
	requireAdminActor();

	const [model] = await db
		.select({
			slug: models.slug,
			displayName: models.displayName,
			provider: models.provider,
			litellmModelName: models.litellmModelName,
			contextLength: models.contextLength,
			docUrl: models.docUrl,
			isActive: models.isActive,
			isAvailable: models.isAvailable,
			family: models.family,
			apiSurfaces: models.apiSurfaces,
			sortOrder: models.sortOrder,
			pricingNote: models.pricingNote,
			referenceDocs: models.referenceDocs
		})
		.from(models)
		// Unlike `getModel`, no `isActive` check: editing a deactivated model is the reason this
		// page exists at all.
		.where(eq(models.slug, slug))
		.limit(1);

	if (!model) error(404, 'No such model');

	const [doc] = await db
		.select({
			contentMd: modelDocs.contentMd,
			updatedAt: modelDocs.updatedAt,
			updatedByEmail: user.email
		})
		.from(modelDocs)
		// Left, not inner: `updated_by` is `set null`, and a deleted staff account must not hide
		// the description they wrote.
		.leftJoin(user, eq(user.id, modelDocs.updatedBy))
		.where(eq(modelDocs.modelSlug, slug))
		.limit(1);

	const { referenceDocs, ...rest } = model;
	const contentMd = doc?.contentMd ?? modelDocTemplate(model);

	return {
		...rest,
		referenceDocs: readReferenceDocs(referenceDocs),
		doc: {
			contentMd,
			// Rendered by exactly the code that renders the public page, so the preview cannot be
			// a preview of a different page.
			html: await renderModelDoc(contentMd),
			isTemplate: doc === undefined,
			updatedAt: doc?.updatedAt ?? null,
			updatedByEmail: doc?.updatedByEmail ?? null
		}
	};
});

/**
 * Lists or unlists a model.
 *
 * Editorial, not access control: it removes the model from `listModels` and makes `getModel`
 * throw 404. The proxy goes on serving it to any key that names it, which is why there is no
 * LiteLLM call here and why the page says so above the table.
 *
 * Rendered per row through `setModelActive.for(slug)` so one row's pending state stays its own.
 * Do not read that as progressive enhancement: the table sits inside a `<svelte:boundary>` with
 * a `pending` snippet, and SSR renders the snippet and ignores the content, so with scripting
 * off the page is a skeleton and no `<form>` ever reaches the browser.
 */
export const setModelActive = form(
	z.object({ slug: slugSchema, intent: z.enum(['activate', 'deactivate']) }),
	async ({ slug, intent }) => {
		requireAdminActor();

		const isActive = intent === 'activate';

		const [updated] = await db
			.update(models)
			.set({ isActive, updatedAt: new Date() })
			.where(eq(models.slug, slug))
			.returning({ slug: models.slug });

		if (!updated) error(404, 'No such model');

		void listAdminModels().refresh();

		return { slug, isActive };
	}
);

/**
 * Marks a model working or down, by hand, from the back office.
 *
 * Distinct from `setModelActive` and never confused with it (§7.3): this does not touch the
 * public catalogue or the proxy configuration. It exists so an admin can flag a known outage
 * before automated monitoring notices, and clear it once the provider recovers.
 *
 * Rendered per row through `setModelAvailable.for(slug)`, same reasoning as `setModelActive`.
 */
export const setModelAvailable = form(
	z.object({ slug: slugSchema, intent: z.enum(['mark_available', 'mark_unavailable']) }),
	async ({ slug, intent }) => {
		requireAdminActor();

		const isAvailable = intent === 'mark_available';

		const [updated] = await db
			.update(models)
			.set({ isAvailable, updatedAt: new Date() })
			.where(eq(models.slug, slug))
			.returning({ slug: models.slug });

		if (!updated) error(404, 'No such model');

		void listAdminModels().refresh();

		return { slug, isAvailable };
	}
);

const modelFamilySchema = z.enum(MODEL_FAMILIES);
const apiSurfaceSchema = z.enum(API_SURFACES);

/**
 * Unchecked checkboxes are simply absent from `FormData` (§9), so a family with every surface
 * unchecked arrives as `undefined` rather than `[]` — defaulted here so the `min(1)` below has
 * something to reject instead of throwing on a missing field.
 */
const apiSurfacesInput = z
	.array(apiSurfaceSchema)
	.optional()
	.transform((value) => value ?? [])
	.pipe(
		z
			.array(apiSurfaceSchema)
			.min(
				1,
				'At least one surface has to stay checked — a model reachable on none of them is unreachable, not merely mistranslated.'
			)
	);

/**
 * Which family a model belongs to, and which of the three proxy surfaces answer for it.
 *
 * Both are read by `ModelIntegrationTab` (which surface is "native" for the family) and by the
 * public `/models` family filter — neither is cosmetic, both are what a caller's request
 * actually depends on.
 */
export const saveModelSurfaces = form(
	z.object({ slug: slugSchema, family: modelFamilySchema, apiSurfaces: apiSurfacesInput }),
	async ({ slug, family, apiSurfaces }) => {
		requireAdminActor();

		const [updated] = await db
			.update(models)
			.set({ family, apiSurfaces, updatedAt: new Date() })
			.where(eq(models.slug, slug))
			.returning({ slug: models.slug });

		if (!updated) error(404, 'No such model');

		void getModelEditor(slug).refresh();
		void listAdminModels().refresh();

		return { ok: true } as const;
	}
);

/**
 * Renders a draft for the editor's preview pane.
 *
 * A `command` rather than a `query`: a query's argument is its cache key, and keying a cache by
 * every intermediate draft of a multi-kilobyte document retains every keystroke's worth of
 * markdown for as long as the page lives. Commands may not run during render, which is fine —
 * the first preview arrives inside `getModelEditor`, already rendered.
 */
export const renderModelDocPreview = command(
	z.object({ contentMd: previewMdSchema }),
	async ({ contentMd }) => {
		requireAdminActor();

		// The one renderer. `render-model-doc.ts` exists because mdsvex passed `<script>`,
		// `onerror` and `javascript:` straight through and the output is injected with `{@html}`;
		// a preview rendered any other way would be a preview of a different page.
		return { html: await renderModelDoc(contentMd) };
	}
);

export const saveModelDoc = form(
	z.object({ slug: slugSchema, contentMd: contentMdSchema }),
	async ({ slug, contentMd }) => {
		const actor = requireAdminActor();

		const [model] = await db
			.select({ slug: models.slug })
			.from(models)
			.where(eq(models.slug, slug))
			.limit(1);

		if (!model) error(404, 'No such model');

		const now = new Date();

		// One statement rather than select-then-insert: `model_docs` is keyed by `model_slug`, and
		// two editors saving at once would otherwise race on the existence check.
		await db
			.insert(modelDocs)
			.values({ modelSlug: slug, contentMd, updatedAt: now, updatedBy: actor.id })
			.onConflictDoUpdate({
				target: modelDocs.modelSlug,
				set: { contentMd, updatedAt: now, updatedBy: actor.id }
			});

		void getModelEditor(slug).refresh();
		// The list shows a "No description" badge, which this write is what clears.
		void listAdminModels().refresh();

		// `getModel(slug)` is not refreshed: it carries no cache today (§9 lists it as a candidate
		// for one), and refreshing a query no page on screen is holding buys nothing. When a cache
		// is added there, this is the line that has to invalidate it.
		return { ok: true } as const;
	}
);

export const savePricingNote = form(
	z.object({ slug: slugSchema, pricingNote: pricingNoteSchema }),
	async ({ slug, pricingNote }) => {
		requireAdminActor();

		const [updated] = await db
			.update(models)
			// Empty means "no price published", which is `null` — an empty string would render as a
			// blank cell that looks like a bug.
			.set({ pricingNote: pricingNote === '' ? null : pricingNote, updatedAt: new Date() })
			.where(eq(models.slug, slug))
			.returning({ slug: models.slug });

		if (!updated) error(404, 'No such model');

		void getModelEditor(slug).refresh();
		void listAdminModels().refresh();

		return { ok: true } as const;
	}
);

export const saveReferenceDocs = form(
	z.object({
		slug: slugSchema,
		// Absent entirely when every row has been removed: an input that is not rendered
		// contributes nothing to the FormData Kit builds `data` from.
		links: z
			.array(referenceLinkSchema)
			.max(12, 'Twelve links is more than anyone reads.')
			.optional()
	}),
	async ({ slug, links }) => {
		requireAdminActor();

		const rows = links ?? [];

		const [updated] = await db
			.update(models)
			// The column is the whole list, so saving is a replacement. `null` rather than `[]` for
			// an empty one, matching every row that has never had links.
			.set({ referenceDocs: rows.length > 0 ? rows : null, updatedAt: new Date() })
			.where(eq(models.slug, slug))
			.returning({ slug: models.slug });

		if (!updated) error(404, 'No such model');

		// Not `listAdminModels()`: the list shows no column for these.
		void getModelEditor(slug).refresh();

		return { ok: true } as const;
	}
);
