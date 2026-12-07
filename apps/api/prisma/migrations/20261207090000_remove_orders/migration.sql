-- 2026-12-07 (user decision): the institution has its own ordering system, so orders, suppliers, prices,
-- receiving from an order and the request ↔ order link are removed. Only demo data existed in these
-- tables (approved). Audit-log rows about orders stay as history. Hand-written.

-- Bell notices that only existed for orders ("הכיסא שהוזמן הגיע").
DELETE FROM "notifications" WHERE "kind" = 'ordered_chair_arrived';
ALTER TABLE "notifications" DROP CONSTRAINT IF EXISTS "notifications_ordered_chair_arrived_fields";

-- Order documents (kept with an order, not with an addition of chairs).
DELETE FROM "purchase_documents" WHERE "order_id" IS NOT NULL;
ALTER TABLE "purchase_documents" DROP CONSTRAINT IF EXISTS "purchase_documents_one_owner";
ALTER TABLE "purchase_documents" DROP CONSTRAINT IF EXISTS "purchase_documents_order_id_fkey";
DROP INDEX IF EXISTS "purchase_documents_order_id_idx";
ALTER TABLE "purchase_documents" DROP COLUMN "order_id";
ALTER TABLE "purchase_documents" ALTER COLUMN "receipt_id" SET NOT NULL;

-- Requests: no order any more (the manual "הוזמן" / "התקבל" / "בוטלה" and ordered_at stay).
ALTER TABLE "chair_requests" DROP CONSTRAINT IF EXISTS "chair_requests_order_only_when_ordered";
ALTER TABLE "chair_requests" DROP CONSTRAINT IF EXISTS "chair_requests_order_id_fkey";
DROP INDEX IF EXISTS "chair_requests_order_id_idx";
ALTER TABLE "chair_requests" DROP COLUMN "order_id";

-- Additions of chairs: no order line, no source, no manufacturer on the line.
ALTER TABLE "receipt_lines" DROP CONSTRAINT IF EXISTS "receipt_lines_order_line_id_fkey";
DROP INDEX IF EXISTS "receipt_lines_order_line_id_idx";
ALTER TABLE "receipt_lines" DROP COLUMN "order_line_id";
ALTER TABLE "receipt_lines" DROP COLUMN "manufacturer";
ALTER TABLE "receipts" DROP CONSTRAINT IF EXISTS "receipts_order_matches_source";
ALTER TABLE "receipts" DROP CONSTRAINT IF EXISTS "receipts_order_id_fkey";
DROP INDEX IF EXISTS "receipts_order_id_idx";
ALTER TABLE "receipts" DROP COLUMN "order_id";
ALTER TABLE "receipts" DROP COLUMN "source";
DROP TYPE "ReceiptSource";

-- The order tables themselves.
DROP TABLE "order_lines";
DROP TABLE "orders";
DROP TABLE "suppliers";
