-- 002: Catalogue and donation workflow tables.
-- These are created now so the schema is complete; the API for them is Phase 2+.

CREATE TABLE categories (
  id        INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name      TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  parent_id INTEGER REFERENCES categories (id) ON DELETE RESTRICT,
  active    BOOLEAN NOT NULL DEFAULT true,
  -- NULLS NOT DISTINCT (PostgreSQL 15+) also makes top-level names unique.
  CONSTRAINT categories_parent_name_key UNIQUE NULLS NOT DISTINCT (parent_id, name),
  CHECK (parent_id IS NULL OR parent_id <> id)
);

CREATE INDEX categories_parent_id_idx ON categories (parent_id);

CREATE TABLE donations (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  donor_id          UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  -- NULL while the donation is a DRAFT and no organization has been chosen yet.
  org_id            UUID REFERENCES organizations (id) ON DELETE RESTRICT,
  status            TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN (
                      'DRAFT', 'REQUESTED', 'ACCEPTED', 'SCHEDULED', 'COLLECTED',
                      'DISTRIBUTED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'DISPUTED')),
  pickup_address_id UUID REFERENCES addresses (id) ON DELETE RESTRICT,
  -- Pickup window, e.g. '[2026-01-10 10:00+05:30, 2026-01-10 12:00+05:30)'.
  scheduled_slot    TSTZRANGE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at      TIMESTAMPTZ,
  CHECK (status = 'DRAFT' OR org_id IS NOT NULL),
  CHECK (scheduled_slot IS NULL OR NOT isempty(scheduled_slot))
);

CREATE INDEX donations_donor_id_idx ON donations (donor_id);
CREATE INDEX donations_org_id_idx ON donations (org_id);
CREATE INDEX donations_status_idx ON donations (status);

CREATE TABLE donation_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  donation_id UUID NOT NULL REFERENCES donations (id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories (id) ON DELETE RESTRICT,
  quantity    INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 1000),
  condition   TEXT NOT NULL CHECK (condition IN ('new', 'like_new', 'good', 'fair')),
  notes       TEXT CHECK (char_length(notes) <= 500)
);

CREATE INDEX donation_items_donation_id_idx ON donation_items (donation_id);
CREATE INDEX donation_items_category_id_idx ON donation_items (category_id);

CREATE TABLE collection_requests (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  donation_id      UUID NOT NULL REFERENCES donations (id) ON DELETE CASCADE,
  org_id           UUID NOT NULL REFERENCES organizations (id) ON DELETE RESTRICT,
  status           TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  proposed_slot    TSTZRANGE,
  rejection_reason TEXT CHECK (char_length(rejection_reason) <= 500),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status <> 'rejected' OR rejection_reason IS NOT NULL)
);

CREATE INDEX collection_requests_donation_id_idx ON collection_requests (donation_id);
CREATE INDEX collection_requests_org_id_idx ON collection_requests (org_id);
CREATE INDEX collection_requests_status_idx ON collection_requests (status);

-- Append-only audit trail of donation status changes.
CREATE TABLE status_history (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  donation_id UUID NOT NULL REFERENCES donations (id) ON DELETE CASCADE,
  from_status TEXT CHECK (from_status IN (
                'DRAFT', 'REQUESTED', 'ACCEPTED', 'SCHEDULED', 'COLLECTED',
                'DISTRIBUTED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'DISPUTED')),
  to_status   TEXT NOT NULL CHECK (to_status IN (
                'DRAFT', 'REQUESTED', 'ACCEPTED', 'SCHEDULED', 'COLLECTED',
                'DISTRIBUTED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'DISPUTED')),
  changed_by  UUID REFERENCES users (id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX status_history_donation_id_idx ON status_history (donation_id, created_at);
