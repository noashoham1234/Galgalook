-- 4R-e (2026-12-02): accessories belong to the PATIENT; a chair may be private.

-- Accessories of a patient ("ציוד נלווה"), chosen in the patient dialog.
CREATE TABLE "patient_accessories" (
    "patient_id" UUID NOT NULL,
    "accessory_type_id" UUID NOT NULL,
    CONSTRAINT "patient_accessories_pkey" PRIMARY KEY ("patient_id", "accessory_type_id")
);
CREATE INDEX "patient_accessories_accessory_type_id_idx" ON "patient_accessories"("accessory_type_id");
ALTER TABLE "patient_accessories" ADD CONSTRAINT "patient_accessories_patient_id_fkey"
  FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "patient_accessories" ADD CONSTRAINT "patient_accessories_accessory_type_id_fkey"
  FOREIGN KEY ("accessory_type_id") REFERENCES "accessory_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Existing data: the accessories of every chair assigned now go to its patient.
-- The chairs' own rows (wheelchair_accessories) stay as they are – kept, no longer shown.
INSERT INTO "patient_accessories" ("patient_id", "accessory_type_id")
SELECT DISTINCT a."patient_id", wa."accessory_type_id"
FROM "assignments" a
JOIN "wheelchair_accessories" wa ON wa."wheelchair_id" = a."wheelchair_id"
WHERE a."ended_at" IS NULL
ON CONFLICT DO NOTHING;

-- Private chairs: "של המוסד" (default, every existing chair) or "פרטי" with its owner.
CREATE TYPE "ChairOwnership" AS ENUM ('institution', 'private');
ALTER TABLE "wheelchairs" ADD COLUMN "ownership" "ChairOwnership" NOT NULL DEFAULT 'institution';
ALTER TABLE "wheelchairs" ADD COLUMN "owner_patient_id" UUID;
CREATE INDEX "wheelchairs_owner_patient_id_idx" ON "wheelchairs"("owner_patient_id");
ALTER TABLE "wheelchairs" ADD CONSTRAINT "wheelchairs_owner_patient_id_fkey"
  FOREIGN KEY ("owner_patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "wheelchairs" ADD CONSTRAINT "wheelchairs_private_has_owner"
  CHECK (("ownership" = 'private') = ("owner_patient_id" IS NOT NULL));
