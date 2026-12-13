-- "פניות לפיזיותרפיה" (2026-12-14): management passes a request of a patient's family / private
-- caregiver to physiotherapy; physiotherapy moves it "בקשה" → "בטיפול" → "טופל". Never deleted.
CREATE TYPE "PhysioRequestSource" AS ENUM ('family', 'private_caregiver');
CREATE TYPE "PhysioRequestStatus" AS ENUM ('requested', 'in_progress', 'done');

CREATE TABLE "physio_requests" (
    "id" UUID NOT NULL,
    "request_number" SERIAL NOT NULL,
    "patient_id" UUID NOT NULL,
    "source" "PhysioRequestSource" NOT NULL,
    "content" TEXT NOT NULL,
    "status" "PhysioRequestStatus" NOT NULL DEFAULT 'requested',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "taken_at" TIMESTAMPTZ(3),
    "taken_by_id" UUID,
    "done_at" TIMESTAMPTZ(3),
    "done_by_id" UUID,
    "done_note" TEXT,

    CONSTRAINT "physio_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "physio_requests_request_number_key" ON "physio_requests"("request_number");
CREATE INDEX "physio_requests_status_created_at_idx" ON "physio_requests"("status", "created_at");
CREATE INDEX "physio_requests_patient_id_created_at_idx" ON "physio_requests"("patient_id", "created_at");

ALTER TABLE "physio_requests" ADD CONSTRAINT "physio_requests_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "physio_requests" ADD CONSTRAINT "physio_requests_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "physio_requests" ADD CONSTRAINT "physio_requests_taken_by_id_fkey" FOREIGN KEY ("taken_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "physio_requests" ADD CONSTRAINT "physio_requests_done_by_id_fkey" FOREIGN KEY ("done_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The text: 1–2000 characters; the note at "טופל": up to 500, only then.
ALTER TABLE "physio_requests" ADD CONSTRAINT "physio_requests_content_length" CHECK (char_length(btrim("content")) BETWEEN 1 AND 2000);
ALTER TABLE "physio_requests" ADD CONSTRAINT "physio_requests_done_note_length" CHECK ("done_note" IS NULL OR char_length("done_note") <= 500);
-- The steps keep their fields in step: "בקשה" has none, "בטיפול" who took it, "טופל" both (+ the note, optional).
ALTER TABLE "physio_requests" ADD CONSTRAINT "physio_requests_status_fields" CHECK (
  ("status" = 'requested' AND "taken_at" IS NULL AND "taken_by_id" IS NULL AND "done_at" IS NULL AND "done_by_id" IS NULL AND "done_note" IS NULL)
  OR ("status" = 'in_progress' AND "taken_at" IS NOT NULL AND "taken_by_id" IS NOT NULL AND "done_at" IS NULL AND "done_by_id" IS NULL AND "done_note" IS NULL)
  OR ("status" = 'done' AND "taken_at" IS NOT NULL AND "taken_by_id" IS NOT NULL AND "done_at" IS NOT NULL AND "done_by_id" IS NOT NULL AND "done_at" >= "taken_at")
);
ALTER TABLE "physio_requests" ADD CONSTRAINT "physio_requests_taken_after_created" CHECK ("taken_at" IS NULL OR "taken_at" >= "created_at");

-- Bell notices about a request: "physio_request_new" (to physiotherapy, from the sender) and
-- "physio_request_status" (to the sender: the new step, from who moved it).
ALTER TABLE "notifications" ADD COLUMN "physio_request_id" UUID;
ALTER TABLE "notifications" ADD COLUMN "physio_request_status" "PhysioRequestStatus";
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_physio_request_id_fkey" FOREIGN KEY ("physio_request_id") REFERENCES "physio_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "notifications_physio_request_id_idx" ON "notifications"("physio_request_id");
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_physio_request_new_check"
  CHECK ("kind" <> 'physio_request_new' OR ("physio_request_id" IS NOT NULL AND "subject_user_id" IS NOT NULL));
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_physio_request_status_check"
  CHECK ("kind" <> 'physio_request_status' OR ("physio_request_id" IS NOT NULL AND "physio_request_status" IS NOT NULL AND "subject_user_id" IS NOT NULL));
