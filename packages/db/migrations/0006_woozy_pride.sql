ALTER TABLE "monitors" DROP CONSTRAINT "monitors_interval_check";--> statement-breakpoint
ALTER TABLE "monitors" ADD COLUMN "kind" text DEFAULT 'http' NOT NULL;--> statement-breakpoint
ALTER TABLE "monitors" ADD COLUMN "ping_token_hash" text;--> statement-breakpoint
ALTER TABLE "monitors" ADD COLUMN "ping_token_encrypted" text;--> statement-breakpoint
ALTER TABLE "monitors" ADD COLUMN "grace_seconds" integer;--> statement-breakpoint
ALTER TABLE "monitors" ADD COLUMN "expect_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "monitors" ADD COLUMN "last_ping_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "monitors" ADD CONSTRAINT "monitors_pingTokenHash_unique" UNIQUE("ping_token_hash");--> statement-breakpoint
ALTER TABLE "monitors" ADD CONSTRAINT "monitors_interval_check" CHECK ("monitors"."interval_seconds" between 30 and 604800);