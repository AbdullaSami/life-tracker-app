CREATE TABLE "payback_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transaction_id" uuid NOT NULL,
	"expense_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	"share_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "payback_allocations_pair_idx" ON "payback_allocations" USING btree ("transaction_id","expense_id");--> statement-breakpoint
CREATE INDEX "payback_allocations_expense_idx" ON "payback_allocations" USING btree ("expense_id");