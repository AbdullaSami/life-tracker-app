ALTER TABLE "subscription_payments" ADD COLUMN "currency" text DEFAULT 'EGP' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD COLUMN "due_on" date;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD COLUMN "matched" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "amount_varies" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "anchor_day" smallint;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "due_alert_for" date;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "trial_alert_for" date;