ALTER TABLE "instance_setting" RENAME TO "setting";--> statement-breakpoint
ALTER TABLE "setting" DROP CONSTRAINT "instance_setting_pkey";--> statement-breakpoint
ALTER TABLE "setting" ADD COLUMN "organization_id" uuid;--> statement-breakpoint
ALTER TABLE "setting" ADD CONSTRAINT "setting_organization_id_key_unique" UNIQUE NULLS NOT DISTINCT("organization_id","key");--> statement-breakpoint
ALTER TABLE "setting" ADD CONSTRAINT "setting_organization_id_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;