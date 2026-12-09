ALTER TABLE "courses" ADD COLUMN "platform" text;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "hours" smallint;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "sections_done" smallint;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "sections_total" smallint;--> statement-breakpoint
ALTER TABLE "reminders" ADD COLUMN "repeat_days" smallint[];--> statement-breakpoint
ALTER TABLE "reminders" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "reminders" ADD COLUMN "job_id" uuid;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "study_goal_minutes_per_week" integer DEFAULT 360 NOT NULL;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;