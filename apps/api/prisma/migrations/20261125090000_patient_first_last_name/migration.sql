-- Patients: one "display name" becomes first name + last name (shown "שם משפחה שם פרטי").
-- Hand-written so existing names are copied first; nothing is lost.

ALTER TABLE "patients" ADD COLUMN "first_name" TEXT;
ALTER TABLE "patients" ADD COLUMN "last_name" TEXT;

-- Demo patients "מטופל/ת הדגמה 07" → last name "הדגמה", first name "מטופל/ת 07".
-- Any other name is read as "first last": the first word is the first name.
UPDATE "patients"
SET
  "first_name" = CASE
    WHEN "display_name" ~ '^מטופל/ת הדגמה [0-9]+$' THEN 'מטופל/ת ' || substring("display_name" from '([0-9]+)$')
    WHEN position(' ' in btrim("display_name")) > 0 THEN split_part(btrim("display_name"), ' ', 1)
    ELSE btrim("display_name")
  END,
  "last_name" = CASE
    WHEN "display_name" ~ '^מטופל/ת הדגמה [0-9]+$' THEN 'הדגמה'
    WHEN position(' ' in btrim("display_name")) > 0
      THEN btrim(substring(btrim("display_name") from position(' ' in btrim("display_name")) + 1))
    ELSE ''
  END;

ALTER TABLE "patients" ALTER COLUMN "first_name" SET NOT NULL;
ALTER TABLE "patients" ALTER COLUMN "last_name" SET NOT NULL;

-- The old column is removed only after its content was copied above.
ALTER TABLE "patients" DROP COLUMN "display_name";

CREATE INDEX "patients_last_name_first_name_idx" ON "patients"("last_name", "first_name");
