-- Hand-edited after `drizzle-kit generate`. Three things drizzle cannot know:
--
--   1. `models.family` cannot be born NOT NULL on a table that already has rows, so it
--      arrives nullable, gets backfilled, and is tightened at the end.
--   2. `billing_pricing` is useless empty — the ingestion service prices nothing without a
--      row, so the initial grid is part of the migration rather than a step someone has to
--      remember. Its literals must stay identical to `INITIAL_GRID` in
--      `@teggrouter/shared`; `migrations.spec.ts` asserts it.
--   3. The seeded catalogue carries two models outside the five families we sell, and eight
--      `pricing_note` values asserting a per-token price that the tier grid makes false.
--      A reseed would not fix them: `seed.ts` inserts with `onConflictDoNothing`.
--
-- Nothing here is destructive beyond those two seeded rows, and no real catalogue exists yet.

CREATE TABLE "billing_pricing" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cauris_per_usd" numeric(20, 6) NOT NULL,
	"cost_tiers" jsonb NOT NULL,
	"sale_tiers" jsonb NOT NULL,
	"note" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_pricing_rate_positive_check" CHECK ("billing_pricing"."cauris_per_usd" > 0),
	CONSTRAINT "billing_pricing_tiers_check" CHECK (jsonb_typeof("billing_pricing"."cost_tiers") = 'array' and jsonb_array_length("billing_pricing"."cost_tiers") > 0
			    and jsonb_typeof("billing_pricing"."sale_tiers") = 'array' and jsonb_array_length("billing_pricing"."sale_tiers") > 0),
	CONSTRAINT "billing_pricing_note_check" CHECK (length(trim("billing_pricing"."note")) > 0)
);
--> statement-breakpoint
CREATE TABLE "provider_health_checks" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_available" boolean NOT NULL,
	"latency_ms" integer
);
--> statement-breakpoint
ALTER TABLE "billing_pricing" ADD CONSTRAINT "billing_pricing_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "billing_pricing_created_idx" ON "billing_pricing" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "provider_health_checks_checked_idx" ON "provider_health_checks" USING btree ("checked_at" DESC NULLS LAST);--> statement-breakpoint

-- The grid of §8.1bis: provider tiers 2.7 / 13 / 100 cauris at 500 cauris per dollar, sold
-- at 3.5 / 16 / 125 credits. Upper bounds are inclusive; the last tier is open-ended.
INSERT INTO "billing_pricing" ("cauris_per_usd", "cost_tiers", "sale_tiers", "note") VALUES (
	'500',
	'[{"upTo":10000,"cauris":"2.7"},{"upTo":100000,"cauris":"13"},{"upTo":null,"cauris":"100"}]'::jsonb,
	'[{"upTo":10000,"credits":"3.5"},{"upTo":100000,"credits":"16"},{"upTo":null,"credits":"125"}]'::jsonb,
	'Initial grid (spec 8.1bis): provider tiers 2.7 / 13 / 100 cauris at 500 cauris per dollar, sale tiers 3.5 / 16 / 125 credits.'
);--> statement-breakpoint

-- `incomplete` joins the statuses: the request ran, tokens were spent, and the provider
-- bills it, so we do too. Every existing row is already one of the other three.
ALTER TABLE "usage_events" DROP CONSTRAINT "usage_events_status_check";--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "pricing_id" uuid;--> statement-breakpoint
ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_pricing_id_billing_pricing_id_fk" FOREIGN KEY ("pricing_id") REFERENCES "public"."billing_pricing"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_status_check" CHECK ("usage_events"."status" in ('success', 'incomplete', 'error', 'timeout'));--> statement-breakpoint

-- Nullable for now; tightened once the backfill below has run.
ALTER TABLE "models" ADD COLUMN "family" text;--> statement-breakpoint
ALTER TABLE "models" ADD COLUMN "api_surfaces" jsonb DEFAULT '["chat_completions","responses","messages"]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "models" ADD COLUMN "is_available" boolean DEFAULT true NOT NULL;--> statement-breakpoint

-- Seeded demonstration rows outside the five families of §1. Named explicitly rather than
-- matched by pattern, so this cannot quietly take a model somebody meant to keep.
DELETE FROM "models" WHERE "slug" IN ('gemini-3-5-pro', 'llama-4-405b');--> statement-breakpoint

-- Every slug we ship is `<family>-<rest>`, and §8.1 settles that the slug, the client-facing
-- model name and the upstream code are the same string.
UPDATE "models" SET
	"family" = split_part("slug", '-', 1),
	"litellm_model_name" = "slug"
WHERE "family" IS NULL;--> statement-breakpoint

UPDATE "models" SET "pricing_note" =
	'Priced by the tier the request''s total tokens fall into, the same grid as every model here. Long context is never a surcharge: a 90,000-token request costs what a 15,000-token one costs.'
WHERE "pricing_note" ILIKE '%per million%';--> statement-breakpoint

-- Fails loudly, by design, on any row whose slug does not start with one of the five
-- families. A catalogue nobody expected is exactly what should stop a migration.
ALTER TABLE "models" ALTER COLUMN "family" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "models" ADD CONSTRAINT "models_family_check" CHECK ("models"."family" in ('claude', 'gpt', 'qwen', 'deepseek', 'glm'));--> statement-breakpoint
ALTER TABLE "models" ADD CONSTRAINT "models_api_surfaces_check" CHECK (jsonb_typeof("models"."api_surfaces") = 'array' and jsonb_array_length("models"."api_surfaces") >= 1
			    and "models"."api_surfaces" <@ '["chat_completions","responses","messages"]'::jsonb);
