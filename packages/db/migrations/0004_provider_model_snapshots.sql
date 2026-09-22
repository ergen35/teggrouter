CREATE TABLE "provider_model_snapshots" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"model_ids" jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX "provider_model_snapshots_checked_idx" ON "provider_model_snapshots" USING btree ("checked_at" DESC NULLS LAST);