CREATE TYPE "public"."owed_closure" AS ENUM('settled', 'forgiven');--> statement-breakpoint
CREATE TABLE "owed_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"expense_id" uuid NOT NULL,
	"owed_by" text NOT NULL,
	"amount_minor" bigint NOT NULL,
	"closed" "owed_closure",
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "owed_expenses_expense_idx" ON "owed_expenses" USING btree ("expense_id");