-- "ממתין/ה לכיסא" (2026-12-02, transfer chain): set when a chain leaves the patient without a chair,
-- cleared when they get a chair (or "לא צריך/ה כיסא"). Nothing existing changes.
ALTER TABLE "patients" ADD COLUMN "waiting_since" TIMESTAMPTZ(3);
