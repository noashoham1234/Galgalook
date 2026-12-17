-- 2026-12-17 (user request): a new role "הנהלה בכירה" – view only (dashboard + reports, no patient data).
-- The existing value "management" stays (now shown as "מנהל/ת מוסד"), so no user changes and nothing is deleted.
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'senior_management';
