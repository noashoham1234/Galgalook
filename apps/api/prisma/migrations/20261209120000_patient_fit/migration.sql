-- "One door" (2026-12-09): "מתאים ל…" – the model and seat size that suit a patient (suggestions only).
ALTER TABLE "patients"
  ADD COLUMN "fit_model_id" UUID,
  ADD COLUMN "fit_seat_size_id" UUID;

ALTER TABLE "patients"
  ADD CONSTRAINT "patients_fit_model_id_fkey" FOREIGN KEY ("fit_model_id") REFERENCES "wheelchair_models"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "patients_fit_seat_size_id_fkey" FOREIGN KEY ("fit_seat_size_id") REFERENCES "seat_sizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Existing patients: once, from the chair they have now (their own chair – never a temporary one).
UPDATE "patients" p
SET "fit_model_id" = w."model_id", "fit_seat_size_id" = w."seat_size_id"
FROM "assignments" a
JOIN "wheelchairs" w ON w."id" = a."wheelchair_id"
WHERE a."patient_id" = p."id" AND a."ended_at" IS NULL AND a."temporary" = false
  AND p."fit_model_id" IS NULL AND p."fit_seat_size_id" IS NULL;
