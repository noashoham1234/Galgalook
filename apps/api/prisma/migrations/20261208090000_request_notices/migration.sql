-- 2026-12-08 (the full chair-request flow): two new bell notification kinds.
-- "new_chair_request": a request was sent (to the physio manager and management) – about a request, from its requester.
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_new_chair_request_check"
  CHECK ("kind" <> 'new_chair_request' OR ("chair_request_id" IS NOT NULL AND "subject_user_id" IS NOT NULL));
-- "requested_chair_arrived": a new chair answered an ordered request (to its requester) – about the request and the chair.
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_requested_chair_arrived_check"
  CHECK ("kind" <> 'requested_chair_arrived' OR ("chair_request_id" IS NOT NULL AND "wheelchair_id" IS NOT NULL));
