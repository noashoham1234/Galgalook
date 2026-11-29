-- CreateEnum
CREATE TYPE "RepairPhotoStage" AS ENUM ('opened', 'closed');

-- CreateTable
CREATE TABLE "repairs" (
    "id" UUID NOT NULL,
    "wheelchair_id" UUID NOT NULL,
    "opened_at" TIMESTAMPTZ(3) NOT NULL,
    "opened_by_id" UUID,
    "fault_note" TEXT,
    "closed_at" TIMESTAMPTZ(3),
    "closed_by_id" UUID,
    "fix_note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "repairs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repair_photos" (
    "id" UUID NOT NULL,
    "repair_id" UUID NOT NULL,
    "stage" "RepairPhotoStage" NOT NULL,
    "mime_type" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "uploaded_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "repair_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "repairs_wheelchair_id_opened_at_idx" ON "repairs"("wheelchair_id", "opened_at");

-- CreateIndex
CREATE INDEX "repair_photos_repair_id_idx" ON "repair_photos"("repair_id");

-- AddForeignKey
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_wheelchair_id_fkey" FOREIGN KEY ("wheelchair_id") REFERENCES "wheelchairs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_opened_by_id_fkey" FOREIGN KEY ("opened_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_photos" ADD CONSTRAINT "repair_photos_repair_id_fkey" FOREIGN KEY ("repair_id") REFERENCES "repairs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_photos" ADD CONSTRAINT "repair_photos_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------- Rules (hand-written) ----------

-- At most one open repair per chair.
CREATE UNIQUE INDEX "repairs_one_open_per_wheelchair" ON "repairs"("wheelchair_id") WHERE "closed_at" IS NULL;

-- A repair closes after it opened; what was fixed / who closed exists only on a closed repair.
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_closed_after_opened" CHECK ("closed_at" IS NULL OR "closed_at" >= "opened_at");
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_close_fields_only_when_closed"
  CHECK ("closed_at" IS NOT NULL OR ("fix_note" IS NULL AND "closed_by_id" IS NULL));

-- Photos: JPEG or PNG only, at most 1 MB each (the API checks the file signature too).
ALTER TABLE "repair_photos" ADD CONSTRAINT "repair_photos_mime_type" CHECK ("mime_type" IN ('image/jpeg', 'image/png'));
ALTER TABLE "repair_photos" ADD CONSTRAINT "repair_photos_size" CHECK ("byte_size" > 0 AND "byte_size" <= 1000000 AND "byte_size" = octet_length("data"));

-- Chairs already "בתיקון" before 4b get an open repair (no fault note, opener unknown),
-- so from now on every chair in repair has exactly one open repair. Nothing is deleted.
INSERT INTO "repairs" ("id", "wheelchair_id", "opened_at", "created_at", "updated_at")
SELECT gen_random_uuid(), "id", "updated_at", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "wheelchairs"
WHERE "condition" = 'in_repair' AND "lifecycle" = 'active';
