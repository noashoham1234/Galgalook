-- 2026-12-08 (user request), data only:
-- 1. "כורסא דיאיזה" is called "כורסת דיאליזה" (chairs and requests keep their model – only the name changes).
UPDATE "wheelchair_models" SET "name" = 'כורסת דיאליזה', "updated_at" = now()
WHERE "name" = 'כורסא דיאיזה' AND NOT EXISTS (SELECT 1 FROM "wheelchair_models" WHERE "name" = 'כורסת דיאליזה');
-- 2. A new model "כיסא קל משקל", last in the catalog order.
INSERT INTO "wheelchair_models" ("id", "name", "sort_order", "active", "created_at", "updated_at")
SELECT gen_random_uuid(), 'כיסא קל משקל', COALESCE(MAX("sort_order"), 0) + 1, true, now(), now() FROM "wheelchair_models"
WHERE NOT EXISTS (SELECT 1 FROM "wheelchair_models" WHERE "name" = 'כיסא קל משקל');
