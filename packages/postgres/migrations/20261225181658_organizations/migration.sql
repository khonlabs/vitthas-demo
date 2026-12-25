CREATE TYPE "organization_role" AS ENUM('owner', 'member');--> statement-breakpoint
CREATE TYPE "sample_status" AS ENUM('preparing', 'ready');--> statement-breakpoint
CREATE TABLE "organization" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organization_member" (
	"organization_id" uuid,
	"user_id" uuid,
	"role" "organization_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_member_pkey" PRIMARY KEY("organization_id","user_id")
);
--> statement-breakpoint
-- There was no screen for creating invites before this, so nobody is using the existing rows
DELETE FROM "invitation";--> statement-breakpoint
ALTER TABLE "invitation" DROP CONSTRAINT "invitation_accepted_by_user_id_fkey";--> statement-breakpoint
ALTER TABLE "invitation" DROP CONSTRAINT "invitation_token_hash_key";--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "is_admin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "invitation" ADD COLUMN "organization_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "organization_id" uuid;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "sample" "sample_status";--> statement-breakpoint
-- The system used to have a single team, so everyone and every project move to the same organization
INSERT INTO "organization" ("name") SELECT 'First organization' WHERE EXISTS (SELECT 1 FROM "user");--> statement-breakpoint
INSERT INTO "organization_member" ("organization_id", "user_id", "role", "created_at")
SELECT "organization"."id", "user"."id", "user"."role"::text::"organization_role", "user"."created_at"
FROM "user" CROSS JOIN "organization";--> statement-breakpoint
UPDATE "user" SET "is_admin" = "role" = 'owner';--> statement-breakpoint
UPDATE "project" SET "organization_id" = (SELECT "id" FROM "organization");--> statement-breakpoint
-- Projects that existed before the first account came only from `bun run seed`, and nobody could open them
DELETE FROM "project" WHERE "organization_id" IS NULL;--> statement-breakpoint
ALTER TABLE "project" ALTER COLUMN "organization_id" SET NOT NULL;--> statement-breakpoint
UPDATE "project" SET "sample" = 'ready' WHERE "is_sample";--> statement-breakpoint
ALTER TABLE "user" DROP COLUMN "role";--> statement-breakpoint
ALTER TABLE "invitation" DROP COLUMN "token_hash";--> statement-breakpoint
ALTER TABLE "invitation" DROP COLUMN "accepted_by";--> statement-breakpoint
ALTER TABLE "invitation" DROP COLUMN "accepted_at";--> statement-breakpoint
ALTER TABLE "project" DROP COLUMN "is_sample";--> statement-breakpoint
ALTER TABLE "invitation" ALTER COLUMN "role" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "invitation" ALTER COLUMN "role" SET DATA TYPE "organization_role" USING "role"::text::"organization_role";--> statement-breakpoint
ALTER TABLE "invitation" ALTER COLUMN "email" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_organization_id_email_unique" UNIQUE("organization_id","email");--> statement-breakpoint
CREATE INDEX "organization_member_user_id_index" ON "organization_member" ("user_id");--> statement-breakpoint
CREATE INDEX "project_organization_id_index" ON "project" ("organization_id");--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_organization_id_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "organization_member" ADD CONSTRAINT "organization_member_organization_id_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "organization_member" ADD CONSTRAINT "organization_member_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_organization_id_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;--> statement-breakpoint
DROP TYPE "user_role";