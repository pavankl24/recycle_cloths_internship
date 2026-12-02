-- 004: Phase 2 — NGO onboarding & verification, donor address book, notification links.
-- Additive only: earlier migrations are never edited.

-- ── Organizations: onboarding details ───────────────────────────────────────
ALTER TABLE organizations
  ADD COLUMN description      TEXT CHECK (char_length(description) <= 2000),
  ADD COLUMN contact_person   TEXT CHECK (char_length(contact_person) <= 120),
  ADD COLUMN contact_phone    TEXT CHECK (contact_phone ~ '^\+?[0-9]{10,15}$'),
  ADD COLUMN address_id       UUID REFERENCES addresses (id) ON DELETE SET NULL,
  -- Cities stored in canonical Title Case by the API so equality filters work.
  ADD COLUMN service_cities   TEXT[] NOT NULL DEFAULT '{}'
                                CHECK (cardinality(service_cities) <= 20),
  ADD COLUMN website          TEXT CHECK (char_length(website) <= 300),
  -- Plain link (e.g. a shared drive URL) until private file storage exists.
  ADD COLUMN document_url     TEXT CHECK (char_length(document_url) <= 500),
  ADD COLUMN rejection_reason TEXT CHECK (char_length(rejection_reason) <= 1000),
  ADD COLUMN submitted_at     TIMESTAMPTZ,
  ADD COLUMN suspended        BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN updated_at       TIMESTAMPTZ NOT NULL DEFAULT now();

-- Phase 1 organizations were submitted when they were created.
UPDATE organizations SET submitted_at = created_at WHERE submitted_at IS NULL;

-- A rejected organization must carry the admin's reason.
ALTER TABLE organizations
  ADD CONSTRAINT organizations_rejection_reason_chk
  CHECK (verification_status <> 'rejected' OR rejection_reason IS NOT NULL);

CREATE INDEX organizations_status_city_idx ON organizations (verification_status, city);
CREATE INDEX organizations_service_cities_idx ON organizations USING GIN (service_cities);

-- ── Item categories an organization accepts ─────────────────────────────────
CREATE TABLE org_categories (
  org_id      UUID    NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories (id) ON DELETE RESTRICT,
  PRIMARY KEY (org_id, category_id)
);

CREATE INDEX org_categories_category_id_idx ON org_categories (category_id);

-- ── Verification audit trail ────────────────────────────────────────────────
-- admin_id is NULL for "reopen" entries caused by the organization itself
-- (resubmission after rejection, or editing name/registration no. when verified).
CREATE TABLE verification_log (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id     UUID NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  admin_id   UUID REFERENCES users (id) ON DELETE SET NULL,
  decision   TEXT NOT NULL CHECK (decision IN ('approve', 'reject', 'revoke', 'reopen')),
  reason     TEXT CHECK (char_length(reason) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (decision NOT IN ('reject', 'revoke') OR reason IS NOT NULL)
);

CREATE INDEX verification_log_org_id_idx ON verification_log (org_id, created_at);

-- ── Addresses: address book fields ──────────────────────────────────────────
-- (addresses.user_id already exists since 001.)
ALTER TABLE addresses
  ADD COLUMN label       TEXT NOT NULL DEFAULT 'Home' CHECK (label IN ('Home', 'Work', 'Other')),
  ADD COLUMN is_default  BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN landmark    TEXT CHECK (char_length(landmark) <= 120),
  -- Set instead of deleting when past (finished) donations still reference the row.
  ADD COLUMN archived_at TIMESTAMPTZ,
  ADD COLUMN updated_at  TIMESTAMPTZ NOT NULL DEFAULT now();

-- Carry over Phase 1 defaults from donor_profiles.
UPDATE addresses a SET is_default = true
  FROM donor_profiles dp WHERE dp.default_address_id = a.id;

-- At most one live default per user (the API keeps it at exactly one).
CREATE UNIQUE INDEX addresses_one_default_per_user
  ON addresses (user_id) WHERE is_default AND archived_at IS NULL;

-- ── Notifications: optional in-app link ─────────────────────────────────────
ALTER TABLE notifications
  ADD COLUMN link TEXT CHECK (char_length(link) <= 200);
