-- CreateEnum
CREATE TYPE "ChairRequestStatus" AS ENUM ('open', 'ordered', 'received', 'cancelled');

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "chair_request_id" UUID,
ADD COLUMN     "request_status" "ChairRequestStatus",
ADD COLUMN     "wheelchair_id" UUID;

-- CreateTable
CREATE TABLE "chair_requests" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "model_id" UUID NOT NULL,
    "seat_size_id" UUID NOT NULL,
    "urgent" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "status" "ChairRequestStatus" NOT NULL DEFAULT 'open',
    "requested_by_id" UUID NOT NULL,
    "status_changed_at" TIMESTAMPTZ(3),
    "status_changed_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "chair_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "chair_requests_status_urgent_created_at_idx" ON "chair_requests"("status", "urgent", "created_at");

-- CreateIndex
CREATE INDEX "chair_requests_requested_by_id_idx" ON "chair_requests"("requested_by_id");

-- CreateIndex
CREATE INDEX "chair_requests_patient_id_idx" ON "chair_requests"("patient_id");

-- CreateIndex
CREATE INDEX "chair_requests_model_id_seat_size_id_idx" ON "chair_requests"("model_id", "seat_size_id");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_chair_request_id_fkey" FOREIGN KEY ("chair_request_id") REFERENCES "chair_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_wheelchair_id_fkey" FOREIGN KEY ("wheelchair_id") REFERENCES "wheelchairs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chair_requests" ADD CONSTRAINT "chair_requests_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chair_requests" ADD CONSTRAINT "chair_requests_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "wheelchair_models"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chair_requests" ADD CONSTRAINT "chair_requests_seat_size_id_fkey" FOREIGN KEY ("seat_size_id") REFERENCES "seat_sizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chair_requests" ADD CONSTRAINT "chair_requests_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chair_requests" ADD CONSTRAINT "chair_requests_status_changed_by_id_fkey" FOREIGN KEY ("status_changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------- Rules (hand-written) ----------

-- At most one active (open / ordered) request per patient: one patient, one chair at a time.
CREATE UNIQUE INDEX "chair_requests_one_active_per_patient" ON "chair_requests"("patient_id") WHERE "status" IN ('open', 'ordered');

-- Who changed the status and when exist together (and only after a change).
ALTER TABLE "chair_requests" ADD CONSTRAINT "chair_requests_status_change_fields"
  CHECK (("status_changed_at" IS NULL) = ("status_changed_by_id" IS NULL));
ALTER TABLE "chair_requests" ADD CONSTRAINT "chair_requests_open_unchanged"
  CHECK ("status" <> 'open' OR "status_changed_at" IS NULL);

-- A request-status notification says which status it reports.
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_request_status_kind"
  CHECK ("kind" <> 'chair_request_status' OR ("chair_request_id" IS NOT NULL AND "request_status" IS NOT NULL));
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_matching_chair_kind"
  CHECK ("kind" <> 'matching_chair' OR ("chair_request_id" IS NOT NULL AND "wheelchair_id" IS NOT NULL));

CREATE INDEX "notifications_wheelchair_request_idx" ON "notifications"("wheelchair_id", "chair_request_id");
