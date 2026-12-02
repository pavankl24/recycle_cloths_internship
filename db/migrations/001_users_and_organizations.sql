-- 001: Identity tables — users, addresses, donor profiles, organizations.
-- Enumerated values use TEXT + CHECK (instead of Postgres ENUM types) so later
-- migrations can add values with a simple constraint swap.
-- gen_random_uuid() is built into PostgreSQL 13+ (no extension needed).

CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role          TEXT NOT NULL CHECK (role IN ('donor', 'ngo', 'admin')),
  name          TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  -- Stored lower-cased by the API; the CHECK makes case-insensitive uniqueness hold.
  email         TEXT NOT NULL UNIQUE CHECK (email = lower(email) AND char_length(email) <= 254),
  phone         TEXT CHECK (phone ~ '^\+?[0-9]{10,15}$'),
  -- Format: pbkdf2_sha256$<iterations>$<base64 hash>. Never returned by the API.
  password_hash TEXT NOT NULL,
  salt          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX users_role_idx ON users (role);

-- Addresses belong to a user (owner) so we can authorise access to them later.
CREATE TABLE addresses (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  line1      TEXT NOT NULL CHECK (char_length(line1) BETWEEN 1 AND 200),
  city       TEXT NOT NULL CHECK (char_length(city) BETWEEN 1 AND 80),
  pincode    TEXT NOT NULL CHECK (pincode ~ '^[1-9][0-9]{5}$'), -- Indian PIN code
  lat        NUMERIC(9, 6) CHECK (lat BETWEEN -90 AND 90),
  lng        NUMERIC(9, 6) CHECK (lng BETWEEN -180 AND 180),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((lat IS NULL) = (lng IS NULL)) -- both or neither
);

CREATE INDEX addresses_user_id_idx ON addresses (user_id);
CREATE INDEX addresses_city_idx ON addresses (city);

CREATE TABLE donor_profiles (
  user_id            UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  default_address_id UUID REFERENCES addresses (id) ON DELETE SET NULL
);

-- One organization per NGO-role user. "individual" covers individual beneficiaries.
CREATE TABLE organizations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  type                TEXT NOT NULL CHECK (type IN ('ngo', 'orphanage', 'individual')),
  name                TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  registration_no     TEXT CHECK (char_length(registration_no) <= 64),
  city                TEXT NOT NULL CHECK (char_length(city) BETWEEN 1 AND 80),
  verification_status TEXT NOT NULL DEFAULT 'pending'
                        CHECK (verification_status IN ('pending', 'verified', 'rejected')),
  verified_by         UUID REFERENCES users (id) ON DELETE SET NULL,
  verified_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- A reviewed (verified/rejected) organization must record when it was reviewed.
  CHECK (verification_status = 'pending' OR verified_at IS NOT NULL)
);

CREATE INDEX organizations_city_idx ON organizations (city);
CREATE INDEX organizations_verification_status_idx ON organizations (verification_status);
