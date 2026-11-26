-- Phase 4a: optional notes on an assignment (when assigned / when returned) and the
-- answer at the return ("הכיסא תקין" / "צריך תיקון"). Old rows keep NULL.
ALTER TABLE "assignments" ADD COLUMN "start_note" TEXT,
ADD COLUMN "end_note" TEXT,
ADD COLUMN "end_condition" "Condition";

-- What happened at the return exists only once the assignment has ended.
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_end_fields_only_when_ended"
  CHECK ("ended_at" IS NOT NULL OR ("end_note" IS NULL AND "end_condition" IS NULL));
