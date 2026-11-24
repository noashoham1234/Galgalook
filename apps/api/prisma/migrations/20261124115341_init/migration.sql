-- CreateEnum
CREATE TYPE "LocationType" AS ENUM ('department', 'storage');

-- CreateEnum
CREATE TYPE "Condition" AS ENUM ('ready', 'in_repair');

-- CreateEnum
CREATE TYPE "Lifecycle" AS ENUM ('active', 'retired');

-- CreateEnum
CREATE TYPE "FootrestType" AS ENUM ('swing_away', 'elevating', 'fixed', 'none');

-- CreateEnum
CREATE TYPE "ArmrestType" AS ENUM ('fixed', 'removable', 'flip_up', 'height_adjustable');

-- CreateTable
CREATE TABLE "departments" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "locations" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "LocationType" NOT NULL,
    "department_id" UUID,
    "sort_order" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wheelchair_models" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "wheelchair_models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seat_sizes" (
    "id" UUID NOT NULL,
    "width_cm" INTEGER NOT NULL,
    "depth_cm" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "seat_sizes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accessory_types" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "accessory_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients" (
    "id" UUID NOT NULL,
    "internal_id" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "department_id" UUID NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wheelchairs" (
    "id" UUID NOT NULL,
    "asset_number" SERIAL NOT NULL,
    "model_id" UUID NOT NULL,
    "seat_size_id" UUID NOT NULL,
    "storage_location_id" UUID,
    "manufacturer" TEXT,
    "serial_number" TEXT,
    "acquisition_date" DATE,
    "footrest_type" "FootrestType",
    "armrest_type" "ArmrestType",
    "notes" TEXT,
    "condition" "Condition" NOT NULL DEFAULT 'ready',
    "lifecycle" "Lifecycle" NOT NULL DEFAULT 'active',
    "retired_at" TIMESTAMPTZ(3),
    "retirement_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "wheelchairs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wheelchair_accessories" (
    "wheelchair_id" UUID NOT NULL,
    "accessory_type_id" UUID NOT NULL,

    CONSTRAINT "wheelchair_accessories_pkey" PRIMARY KEY ("wheelchair_id","accessory_type_id")
);

-- CreateTable
CREATE TABLE "assignments" (
    "id" UUID NOT NULL,
    "wheelchair_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "location_events" (
    "id" UUID NOT NULL,
    "wheelchair_id" UUID NOT NULL,
    "from_location_id" UUID,
    "to_location_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "location_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "departments_name_key" ON "departments"("name");

-- CreateIndex
CREATE UNIQUE INDEX "locations_name_key" ON "locations"("name");

-- CreateIndex
CREATE UNIQUE INDEX "locations_department_id_key" ON "locations"("department_id");

-- CreateIndex
CREATE UNIQUE INDEX "wheelchair_models_name_key" ON "wheelchair_models"("name");

-- CreateIndex
CREATE UNIQUE INDEX "seat_sizes_width_cm_depth_cm_key" ON "seat_sizes"("width_cm", "depth_cm");

-- CreateIndex
CREATE UNIQUE INDEX "accessory_types_name_key" ON "accessory_types"("name");

-- CreateIndex
CREATE UNIQUE INDEX "patients_internal_id_key" ON "patients"("internal_id");

-- CreateIndex
CREATE INDEX "patients_department_id_idx" ON "patients"("department_id");

-- CreateIndex
CREATE UNIQUE INDEX "wheelchairs_asset_number_key" ON "wheelchairs"("asset_number");

-- CreateIndex
CREATE INDEX "wheelchairs_model_id_idx" ON "wheelchairs"("model_id");

-- CreateIndex
CREATE INDEX "wheelchairs_seat_size_id_idx" ON "wheelchairs"("seat_size_id");

-- CreateIndex
CREATE INDEX "wheelchairs_storage_location_id_idx" ON "wheelchairs"("storage_location_id");

-- CreateIndex
CREATE INDEX "wheelchairs_lifecycle_condition_idx" ON "wheelchairs"("lifecycle", "condition");

-- CreateIndex
CREATE INDEX "assignments_wheelchair_id_idx" ON "assignments"("wheelchair_id");

-- CreateIndex
CREATE INDEX "assignments_patient_id_idx" ON "assignments"("patient_id");

-- CreateIndex
CREATE INDEX "location_events_wheelchair_id_at_idx" ON "location_events"("wheelchair_id", "at");

-- CreateIndex
CREATE INDEX "location_events_at_idx" ON "location_events"("at");

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wheelchairs" ADD CONSTRAINT "wheelchairs_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "wheelchair_models"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wheelchairs" ADD CONSTRAINT "wheelchairs_seat_size_id_fkey" FOREIGN KEY ("seat_size_id") REFERENCES "seat_sizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wheelchairs" ADD CONSTRAINT "wheelchairs_storage_location_id_fkey" FOREIGN KEY ("storage_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wheelchair_accessories" ADD CONSTRAINT "wheelchair_accessories_wheelchair_id_fkey" FOREIGN KEY ("wheelchair_id") REFERENCES "wheelchairs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wheelchair_accessories" ADD CONSTRAINT "wheelchair_accessories_accessory_type_id_fkey" FOREIGN KEY ("accessory_type_id") REFERENCES "accessory_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_wheelchair_id_fkey" FOREIGN KEY ("wheelchair_id") REFERENCES "wheelchairs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_events" ADD CONSTRAINT "location_events_wheelchair_id_fkey" FOREIGN KEY ("wheelchair_id") REFERENCES "wheelchairs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_events" ADD CONSTRAINT "location_events_from_location_id_fkey" FOREIGN KEY ("from_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_events" ADD CONSTRAINT "location_events_to_location_id_fkey" FOREIGN KEY ("to_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Rules Prisma cannot express in schema.prisma (hand-written).
-- ---------------------------------------------------------------------------

-- At most one ACTIVE assignment per chair, and per patient
-- (one primary chair per patient; exceptions would be an explicit future policy).
CREATE UNIQUE INDEX "assignments_one_active_per_wheelchair"
  ON "assignments"("wheelchair_id") WHERE "ended_at" IS NULL;
CREATE UNIQUE INDEX "assignments_one_active_per_patient"
  ON "assignments"("patient_id") WHERE "ended_at" IS NULL;

-- An assignment cannot end before it starts.
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_end_after_start"
  CHECK ("ended_at" IS NULL OR "ended_at" >= "started_at");

-- A department location points to its department; a storage room never does.
ALTER TABLE "locations" ADD CONSTRAINT "locations_department_link"
  CHECK (("type" = 'department') = ("department_id" IS NOT NULL));

-- Seat sizes are positive centimetres.
ALTER TABLE "seat_sizes" ADD CONSTRAINT "seat_sizes_positive"
  CHECK ("width_cm" > 0 AND "depth_cm" > 0);

-- Chair numbers start at 1 (chair code WC-000001).
ALTER TABLE "wheelchairs" ADD CONSTRAINT "wheelchairs_asset_number_positive"
  CHECK ("asset_number" > 0);

-- A retired chair records when it was retired.
ALTER TABLE "wheelchairs" ADD CONSTRAINT "wheelchairs_retired_has_date"
  CHECK ("lifecycle" <> 'retired' OR "retired_at" IS NOT NULL);
