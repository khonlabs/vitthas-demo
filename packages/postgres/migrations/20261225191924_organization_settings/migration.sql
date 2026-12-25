ALTER TABLE "instance_setting" RENAME TO "setting";--> statement-breakpoint
ALTER TABLE "setting" DROP CONSTRAINT "instance_setting_pkey";--> statement-breakpoint
ALTER TABLE "setting" ADD COLUMN "organization_id" uuid;--> statement-breakpoint
ALTER TABLE "setting" ADD CONSTRAINT "setting_organization_id_key_unique" UNIQUE NULLS NOT DISTINCT("organization_id","key");--> statement-breakpoint
ALTER TABLE "setting" ADD CONSTRAINT "setting_organization_id_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;--> statement-breakpoint
-- The AI connection was shared by every organization. It stays with the organizations of the admin whose key it is.
INSERT INTO "setting" ("organization_id", "key", "value")
SELECT DISTINCT "organization_member"."organization_id", "setting"."key", "setting"."value"
FROM "setting"
CROSS JOIN "organization_member"
JOIN "user" ON "user"."id" = "organization_member"."user_id"
WHERE "setting"."key" = 'ai' AND "setting"."organization_id" IS NULL
  AND "organization_member"."role" = 'owner' AND "user"."is_admin";--> statement-breakpoint
DELETE FROM "setting" WHERE "key" = 'ai' AND "organization_id" IS NULL;
