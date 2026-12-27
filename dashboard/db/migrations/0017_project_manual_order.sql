DROP INDEX "tasks_project_idx";--> statement-breakpoint
ALTER TABLE "collections" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "collections_project_order_idx" ON "collections" USING btree ("project_id","sort_order");--> statement-breakpoint
CREATE INDEX "tasks_project_idx" ON "tasks" USING btree ("project_id","sort_order");--> statement-breakpoint
-- Start from the order each list showed until now, so nothing moves on its own.
UPDATE "milestones" SET "sort_order" = o."n" FROM (
  SELECT "id", (row_number() OVER (PARTITION BY "project_id" ORDER BY "done", "due_on" ASC NULLS LAST, "sort_order", "created_at") - 1)::int AS "n" FROM "milestones"
) o WHERE "milestones"."id" = o."id";--> statement-breakpoint
UPDATE "collections" SET "sort_order" = o."n" FROM (
  SELECT "id", (row_number() OVER (PARTITION BY "project_id" ORDER BY ("transaction_id" IS NOT NULL), "due_on" ASC NULLS LAST, "created_at") - 1)::int AS "n" FROM "collections"
) o WHERE "collections"."id" = o."id";--> statement-breakpoint
UPDATE "tasks" SET "sort_order" = o."n" FROM (
  SELECT "id", (row_number() OVER (PARTITION BY "project_id" ORDER BY "due_at" ASC NULLS LAST, "created_at" DESC) - 1)::int AS "n" FROM "tasks" WHERE "project_id" IS NOT NULL
) o WHERE "tasks"."id" = o."id";
