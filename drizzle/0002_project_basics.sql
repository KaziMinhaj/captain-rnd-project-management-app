ALTER TABLE "projects" ALTER COLUMN "section_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "deadline" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "edition" text DEFAULT '' NOT NULL;