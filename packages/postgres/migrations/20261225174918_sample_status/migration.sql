CREATE TYPE "sample_status" AS ENUM('preparing', 'ready');--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "sample" "sample_status";--> statement-breakpoint
UPDATE "project" SET "sample" = 'ready' WHERE "is_sample";--> statement-breakpoint
ALTER TABLE "project" DROP COLUMN "is_sample";