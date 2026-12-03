-- 009: Phase 6 security hardening.
--  * Phone numbers and street addresses are encrypted at rest (AES-GCM in the
--    API, key from the DATA_ENCRYPTION_KEY secret). Ciphertext is longer than
--    the plaintext and not a number, so the format/length CHECKs move to the
--    API (zod) and lat/lng become TEXT. City and PIN code stay plaintext so
--    they remain searchable and usable for KPIs.
--  * Refresh tokens (rotating, hashed) and a token version per user, so a
--    password change or account deletion logs out every session.
--  * Login throttling / temporary lockout, keyed by a hash of the email so it
--    behaves the same whether or not the account exists.
--  * Donor account deletion (anonymisation) and protected demo accounts.
-- Additive only: earlier migrations are never edited.

-- ── Encrypted columns ───────────────────────────────────────────────────────
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_phone_check;
ALTER TABLE users ADD CONSTRAINT users_phone_len_chk CHECK (char_length(phone) <= 200);

ALTER TABLE organizations DROP CONSTRAINT IF EXISTS organizations_contact_phone_check;
ALTER TABLE organizations ADD CONSTRAINT organizations_contact_phone_len_chk CHECK (char_length(contact_phone) <= 200);

ALTER TABLE phone_otps DROP CONSTRAINT IF EXISTS phone_otps_phone_check;
ALTER TABLE phone_otps ADD CONSTRAINT phone_otps_phone_len_chk CHECK (char_length(phone) <= 200);

ALTER TABLE addresses DROP CONSTRAINT IF EXISTS addresses_line1_check;
ALTER TABLE addresses DROP CONSTRAINT IF EXISTS addresses_landmark_check;
ALTER TABLE addresses DROP CONSTRAINT IF EXISTS addresses_lat_check;
ALTER TABLE addresses DROP CONSTRAINT IF EXISTS addresses_lng_check;
ALTER TABLE addresses ALTER COLUMN lat TYPE TEXT USING lat::text;
ALTER TABLE addresses ALTER COLUMN lng TYPE TEXT USING lng::text;
ALTER TABLE addresses
  ADD CONSTRAINT addresses_line1_len_chk    CHECK (char_length(line1) BETWEEN 1 AND 600),
  ADD CONSTRAINT addresses_landmark_len_chk CHECK (char_length(landmark) <= 400),
  ADD CONSTRAINT addresses_lat_len_chk      CHECK (char_length(lat) <= 200),
  ADD CONSTRAINT addresses_lng_len_chk      CHECK (char_length(lng) <= 200);

-- ── Sessions ────────────────────────────────────────────────────────────────
-- Bumped on password change / account deletion; access tokens carry it ("tv")
-- and are rejected once it no longer matches.
ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;

-- Opaque refresh tokens; only a SHA-256 hash is stored. Each use rotates the
-- token (replaced_by). Re-using a rotated token revokes the whole family.
CREATE TABLE refresh_tokens (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  family_id    UUID NOT NULL,
  token_hash   TEXT NOT NULL UNIQUE,
  expires_at   TIMESTAMPTZ NOT NULL,
  revoked_at   TIMESTAMPTZ,
  replaced_by  UUID REFERENCES refresh_tokens (id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id) WHERE revoked_at IS NULL;
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);
CREATE INDEX refresh_tokens_expires_idx ON refresh_tokens (expires_at);

-- ── Login throttling ────────────────────────────────────────────────────────
-- key = HMAC of "login:<email>" (no plaintext emails, works for unknown emails).
CREATE TABLE auth_throttle (
  key          TEXT PRIMARY KEY,
  failures     INTEGER NOT NULL DEFAULT 0,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_until TIMESTAMPTZ
);
CREATE INDEX auth_throttle_window_idx ON auth_throttle (window_start);

-- ── Account deletion and demo accounts ──────────────────────────────────────
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_status_check;
ALTER TABLE users ADD CONSTRAINT users_status_check CHECK (status IN ('active', 'suspended', 'deleted'));
ALTER TABLE users ADD COLUMN deleted_at TIMESTAMPTZ;
-- Shared reviewer/demo logins: their password and account cannot be changed
-- or deleted through the API, so one visitor cannot lock out the next.
ALTER TABLE users ADD COLUMN demo_account BOOLEAN NOT NULL DEFAULT false;
