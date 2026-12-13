-- Phase 6d: who opened which patient page, and when (seen only by the physio manager and management).
-- Never deleted; both links RESTRICT.
CREATE TABLE "patient_views" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "viewed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "patient_views_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "patient_views_patient_id_viewed_at_idx" ON "patient_views"("patient_id", "viewed_at" DESC);
CREATE INDEX "patient_views_user_id_idx" ON "patient_views"("user_id");

ALTER TABLE "patient_views" ADD CONSTRAINT "patient_views_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "patient_views" ADD CONSTRAINT "patient_views_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
