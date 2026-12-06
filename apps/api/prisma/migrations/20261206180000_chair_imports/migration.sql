-- Phase 5e (2026-12-06): chairs imported from a CSV file.

-- AlterTable
ALTER TABLE "wheelchairs" ADD COLUMN     "chair_import_id" UUID;

-- CreateTable
CREATE TABLE "chair_imports" (
    "id" UUID NOT NULL,
    "import_number" SERIAL NOT NULL,
    "file_name" TEXT NOT NULL,
    "content_hash" TEXT NOT NULL,
    "row_count" INTEGER NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chair_imports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "chair_imports_import_number_key" ON "chair_imports"("import_number");

-- CreateIndex
CREATE INDEX "chair_imports_content_hash_idx" ON "chair_imports"("content_hash");

-- AddForeignKey
ALTER TABLE "wheelchairs" ADD CONSTRAINT "wheelchairs_chair_import_id_fkey" FOREIGN KEY ("chair_import_id") REFERENCES "chair_imports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chair_imports" ADD CONSTRAINT "chair_imports_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 1..500 rows per import; the hash is a SHA-256 in hex.
ALTER TABLE "chair_imports" ADD CONSTRAINT "chair_imports_row_count" CHECK ("row_count" BETWEEN 1 AND 500);
ALTER TABLE "chair_imports" ADD CONSTRAINT "chair_imports_hash_shape" CHECK ("content_hash" ~ '^[0-9a-f]{64}$');
