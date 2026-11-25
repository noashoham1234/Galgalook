-- Phase 3a: a random QR token per chair (the link printed in the label: /c/<token>).
-- Hand-written: the default is a SQL function, so every insert (API, seed, scripts)
-- gets a token, and existing chairs get their own token when the column is added.

-- 16 bytes from the strong random UUID generator (122 random bits), as URL-safe
-- base64 without padding: 22 characters [A-Za-z0-9_-].
CREATE FUNCTION galgalook_new_qr_token() RETURNS text
LANGUAGE sql VOLATILE
AS $$
  SELECT rtrim(translate(encode(uuid_send(gen_random_uuid()), 'base64'), '+/', '-_'), '=')
$$;

-- A volatile default is evaluated per row, so every existing chair gets a different token.
ALTER TABLE "wheelchairs" ADD COLUMN "qr_token" TEXT NOT NULL DEFAULT galgalook_new_qr_token();

CREATE UNIQUE INDEX "wheelchairs_qr_token_key" ON "wheelchairs"("qr_token");

ALTER TABLE "wheelchairs" ADD CONSTRAINT "wheelchairs_qr_token_format"
  CHECK ("qr_token" ~ '^[A-Za-z0-9_-]{16,64}$');
