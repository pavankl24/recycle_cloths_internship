-- 005: Mobile number verification by one-time code (OTP).

-- NULL until the user proves they own users.phone. Changing the phone
-- number resets it (handled by the API in the same UPDATE).
ALTER TABLE users ADD COLUMN phone_verified_at TIMESTAMPTZ;

-- One row per code sent. Only a hash of the code is stored.
CREATE TABLE phone_otps (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  phone       TEXT NOT NULL CHECK (phone ~ '^\+?[0-9]{10,15}$'),
  code_hash   TEXT NOT NULL,
  attempts    SMALLINT NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 10),
  expires_at  TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- "Latest code for this user" and "how many sent in the last hour".
CREATE INDEX phone_otps_user_id_idx ON phone_otps (user_id, created_at DESC);
