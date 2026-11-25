-- Each department / storage room has a color (user decision 2026-11-25), kept on
-- its location like the floor. Real places get their gemstone / neutral color;
-- any other place a default (changeable in "מחלקות ומיקומים"). Values must be
-- palette colors (checked by the API, see place-colors.ts).
ALTER TABLE "locations" ADD COLUMN "color" TEXT;

UPDATE "locations" SET "color" = CASE "name"
  WHEN 'אודם' THEN '#c62828'
  WHEN 'אחלמה' THEN '#7b1fa2'
  WHEN 'לשם' THEN '#1fb5ad'
  WHEN 'ברקת' THEN '#1e8449'
  WHEN 'יהלום' THEN '#cfd8dc'
  WHEN 'תרשיש' THEN '#81d4fa'
  WHEN 'ספיר' THEN '#1a3d9e'
  WHEN 'ענבר' THEN '#f39c12'
  WHEN 'טופז' THEN '#f6c445'
  WHEN 'שוהם' THEN '#37404a'
  WHEN 'מחסן פיזיותרפיה' THEN '#6d4c41'
  WHEN 'מחסן מבואה' THEN '#a8a29e'
  WHEN 'מחסן קומת כניסה' THEN '#e3d5bc'
  ELSE CASE "type" WHEN 'department' THEN '#c2185b' ELSE '#8d7f73' END
END;

ALTER TABLE "locations" ALTER COLUMN "color" SET NOT NULL;
ALTER TABLE "locations" ADD CONSTRAINT "locations_color_format" CHECK ("color" ~ '^#[0-9a-f]{6}$');
