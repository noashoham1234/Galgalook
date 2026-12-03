-- After the 4R review (2026-12-02), hand-written.

-- 1. Deleting a user = a mark, never a removed row: the history and the audit log keep the
--    name. Only a deactivated user can be deleted; the login name is freed by the API.
ALTER TABLE "users" ADD COLUMN "deleted_at" TIMESTAMPTZ(3);
ALTER TABLE "users" ADD COLUMN "deleted_by_id" UUID;
ALTER TABLE "users" ADD CONSTRAINT "users_deleted_by_id_fkey"
  FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "users" ADD CONSTRAINT "users_deleted_fields_together"
  CHECK (("deleted_at" IS NULL) = ("deleted_by_id" IS NULL));
ALTER TABLE "users" ADD CONSTRAINT "users_deleted_is_inactive"
  CHECK ("deleted_at" IS NULL OR "active" = false);

-- 2. A temporary institution chair for the owner of a private chair while it is in repair.
--    The private chair stays assigned to its owner; the temporary one is a second active
--    assignment, marked "temporary" (at most one per patient).
ALTER TABLE "assignments" ADD COLUMN "temporary" BOOLEAN NOT NULL DEFAULT false;
DROP INDEX "assignments_one_active_per_patient";
CREATE UNIQUE INDEX "assignments_one_active_per_patient"
  ON "assignments"("patient_id") WHERE "ended_at" IS NULL AND NOT "temporary";
CREATE UNIQUE INDEX "assignments_one_active_temporary_per_patient"
  ON "assignments"("patient_id") WHERE "ended_at" IS NULL AND "temporary";

-- 3. The bell reminder "return the temporary chair" names that chair.
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_temporary_chair_has_chair"
  CHECK ("kind" <> 'temporary_chair_return' OR "wheelchair_id" IS NOT NULL);
