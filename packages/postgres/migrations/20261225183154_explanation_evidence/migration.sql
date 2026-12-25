DROP INDEX "issue_explanation_status_index";--> statement-breakpoint
ALTER TABLE "issue_explanation" ADD COLUMN "evidence" jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "issue_explanation" DROP COLUMN "evidence_hash";--> statement-breakpoint
CREATE UNIQUE INDEX "issue_explanation_pending" ON "issue_explanation" ("issue_id") WHERE "status" = 'pending';--> statement-breakpoint
-- Evidence saved before code locations existed counts as having none
UPDATE "issue" SET "evidence" = (
  SELECT jsonb_agg(CASE WHEN item->>'type' = 'exception' THEN '{"stack": []}'::jsonb || item ELSE item END ORDER BY position)
  FROM jsonb_array_elements("evidence") WITH ORDINALITY AS items(item, position)
) WHERE "evidence" @> '[{"type": "exception"}]';
