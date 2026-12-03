-- After the 4R review (2026-12-03), hand-written: when a request was marked "הוזמן". It stays
-- after "התקבל", so the history can count every request that was ordered.
ALTER TABLE "chair_requests" ADD COLUMN "ordered_at" TIMESTAMPTZ(3);

-- Existing requests: from the audit log (the first time each was marked "ordered").
UPDATE "chair_requests" AS r
SET "ordered_at" = a.first_at
FROM (
  SELECT "entity_id", MIN("at") AS first_at
  FROM "audit_logs"
  WHERE "action" = 'chair_request.status_changed' AND "after"->>'status' = 'ordered'
  GROUP BY "entity_id"
) AS a
WHERE a."entity_id" = r."id"::text;

-- An ordered request always has the date (a request now "ordered" without an audit row: its change date).
UPDATE "chair_requests" SET "ordered_at" = "status_changed_at" WHERE "status" = 'ordered' AND "ordered_at" IS NULL;
ALTER TABLE "chair_requests" ADD CONSTRAINT "chair_requests_ordered_has_date"
  CHECK ("status" <> 'ordered' OR "ordered_at" IS NOT NULL);
