-- 008: Phase 5 — complaints and disputes, category management, admin audit
-- log, organization suspension flags, dashboard indexes, demo-dataset flags.

-- ── Complaints ──────────────────────────────────────────────────────────────
-- (complaints exists since 003 with id, donation_id, raised_by, description, status, created_at.)
ALTER TABLE complaints
  ADD COLUMN raised_by_role           TEXT CHECK (raised_by_role IN ('donor', 'ngo')),
  ADD COLUMN org_id                   UUID REFERENCES organizations (id) ON DELETE SET NULL,
  ADD COLUMN type                     TEXT NOT NULL DEFAULT 'other'
                                        CHECK (type IN ('no_show', 'item_mismatch', 'behaviour', 'other')),
  ADD COLUMN admin_id                 UUID REFERENCES users (id) ON DELETE SET NULL,
  ADD COLUMN resolution_note          TEXT CHECK (char_length(resolution_note) <= 1000),
  -- Status the donation had before it became DISPUTED (NULL: it was not moved).
  ADD COLUMN previous_donation_status TEXT CHECK (previous_donation_status IN ('REQUESTED', 'ACCEPTED', 'SCHEDULED', 'COLLECTED')),
  ADD COLUMN donation_outcome         TEXT CHECK (donation_outcome IN ('restore', 'cancel')),
  ADD COLUMN resolved_at              TIMESTAMPTZ,
  ADD COLUMN updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD CONSTRAINT complaints_closed_chk
    CHECK (status NOT IN ('resolved', 'dismissed') OR (resolution_note IS NOT NULL AND resolved_at IS NOT NULL));

DROP INDEX IF EXISTS complaints_status_idx;
CREATE INDEX complaints_status_created_idx ON complaints (status, created_at);
-- One open (open / in_review) complaint per donation per user.
CREATE UNIQUE INDEX complaints_one_open_per_user
  ON complaints (donation_id, raised_by) WHERE status IN ('open', 'in_review');

-- ── Categories ──────────────────────────────────────────────────────────────
ALTER TABLE categories
  ADD COLUMN sort_order  INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN description TEXT CHECK (char_length(description) <= 300);

-- Keep today's alphabetical order as the starting order.
UPDATE categories c SET sort_order = o.rn
  FROM (SELECT id, row_number() OVER (PARTITION BY parent_id ORDER BY name) AS rn FROM categories) o
 WHERE o.id = c.id;

-- ── Admin audit log ─────────────────────────────────────────────────────────
CREATE TABLE admin_actions (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id    UUID REFERENCES users (id) ON DELETE SET NULL,
  action      TEXT NOT NULL CHECK (char_length(action) BETWEEN 1 AND 60),
  entity_type TEXT NOT NULL CHECK (char_length(entity_type) BETWEEN 1 AND 40),
  entity_id   TEXT NOT NULL CHECK (char_length(entity_id) <= 64),
  detail      JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX admin_actions_entity_idx ON admin_actions (entity_type, entity_id, created_at DESC);
CREATE INDEX admin_actions_created_idx ON admin_actions (created_at DESC);

-- ── Donations flagged for admin review (e.g. their NGO was suspended) ──────
ALTER TABLE donations
  ADD COLUMN flagged_at  TIMESTAMPTZ,
  ADD COLUMN flag_reason TEXT CHECK (char_length(flag_reason) <= 300);
CREATE INDEX donations_flagged_idx ON donations (flagged_at) WHERE flagged_at IS NOT NULL;

-- ── Demo dataset flags (wiped with `npm run db:demo -- wipe`) ───────────────
ALTER TABLE users     ADD COLUMN demo_dataset BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE donations ADD COLUMN demo_dataset BOOLEAN NOT NULL DEFAULT false;

-- ── Dashboard indexes ───────────────────────────────────────────────────────
DROP INDEX IF EXISTS donations_status_idx; -- replaced by (status, created_at)
CREATE INDEX donations_status_created_idx ON donations (status, created_at);
CREATE INDEX donations_org_created_idx ON donations (org_id, created_at);
CREATE INDEX donations_created_idx ON donations (created_at);
CREATE INDEX status_history_to_status_idx ON status_history (to_status, created_at);
CREATE INDEX ratings_created_idx ON ratings (created_at);
