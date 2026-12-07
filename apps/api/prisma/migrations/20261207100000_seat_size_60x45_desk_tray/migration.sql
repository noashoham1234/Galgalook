-- 2026-12-07 (user request after the physiotherapists' review), data only:
-- 1. A new seat size 60X45 (also in INITIAL_SEAT_SIZES for new databases).
INSERT INTO "seat_sizes" ("id", "width_cm", "depth_cm", "active", "created_at", "updated_at")
VALUES (gen_random_uuid(), 60, 45, true, now(), now())
ON CONFLICT ("width_cm", "depth_cm") DO NOTHING;

-- 2. The accessory "מגש" is called "שולחנית" (patients keep it; name labels print the new name).
--    Only when no "שולחנית" exists yet (names are unique).
UPDATE "accessory_types" SET "name" = 'שולחנית', "updated_at" = now()
WHERE "name" = 'מגש' AND NOT EXISTS (SELECT 1 FROM "accessory_types" WHERE "name" = 'שולחנית');
