CREATE TABLE "flows" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "flows_name_unique" UNIQUE("name")
);
--> statement-breakpoint
DROP INDEX "template_stages_key_idx";--> statement-breakpoint
ALTER TABLE "project_stages" ADD COLUMN "pos_x" integer;--> statement-breakpoint
ALTER TABLE "project_stages" ADD COLUMN "pos_y" integer;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "flow_id" integer;--> statement-breakpoint
ALTER TABLE "template_stages" ADD COLUMN "flow_id" integer;--> statement-breakpoint
ALTER TABLE "template_stages" ADD COLUMN "pos_x" integer;--> statement-breakpoint
ALTER TABLE "template_stages" ADD COLUMN "pos_y" integer;--> statement-breakpoint
INSERT INTO "flows" ("name", "description", "is_default") SELECT 'Standard book flow', 'The original R&D working flow', true WHERE EXISTS (SELECT 1 FROM "template_stages");--> statement-breakpoint
UPDATE "template_stages" SET "flow_id" = (SELECT "id" FROM "flows" WHERE "is_default" LIMIT 1);--> statement-breakpoint
UPDATE "projects" SET "flow_id" = (SELECT "id" FROM "flows" WHERE "is_default" LIMIT 1);--> statement-breakpoint
ALTER TABLE "template_stages" ALTER COLUMN "flow_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "flow_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_flow_id_flows_id_fk" FOREIGN KEY ("flow_id") REFERENCES "public"."flows"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template_stages" ADD CONSTRAINT "template_stages_flow_id_flows_id_fk" FOREIGN KEY ("flow_id") REFERENCES "public"."flows"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "template_stages_flow_key_idx" ON "template_stages" USING btree ("flow_id","key");