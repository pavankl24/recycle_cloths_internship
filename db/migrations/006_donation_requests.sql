-- 006: Phase 3 — donations, items, requests to NGOs and the status state machine.
-- Additive only: earlier migrations are never edited.

-- ── Donations ───────────────────────────────────────────────────────────────
ALTER TABLE donations
  ADD COLUMN preferred_note TEXT CHECK (char_length(preferred_note) <= 500),
  -- When the NGO's time to answer the current request runs out (REQUESTED only).
  ADD COLUMN expires_at     TIMESTAMPTZ,
  -- When the NGO accepted or rejected the current request.
  ADD COLUMN responded_at   TIMESTAMPTZ,
  -- Reason given with the latest REJECTED / CANCELLED change.
  ADD COLUMN status_reason  TEXT CHECK (char_length(status_reason) <= 500);

-- A draft can be cancelled before any organization was chosen, so CANCELLED
-- may also have no org_id.
ALTER TABLE donations DROP CONSTRAINT donations_check;
ALTER TABLE donations
  ADD CONSTRAINT donations_org_required_chk
  CHECK (status IN ('DRAFT', 'CANCELLED') OR org_id IS NOT NULL);

ALTER TABLE donations
  ADD CONSTRAINT donations_expiry_chk CHECK (status <> 'REQUESTED' OR expires_at IS NOT NULL);

-- Replaced by the composite indexes below (the leading column serves the old queries).
DROP INDEX IF EXISTS donations_donor_id_idx;
DROP INDEX IF EXISTS donations_org_id_idx;
CREATE INDEX donations_donor_status_idx ON donations (donor_id, status);
CREATE INDEX donations_org_status_idx ON donations (org_id, status);
-- Finds overdue requests for the expiry job.
CREATE INDEX donations_requested_expiry_idx ON donations (expires_at) WHERE status = 'REQUESTED';

-- ── Donation items ──────────────────────────────────────────────────────────
ALTER TABLE donation_items DROP CONSTRAINT donation_items_quantity_check;
ALTER TABLE donation_items
  ADD CONSTRAINT donation_items_quantity_check CHECK (quantity BETWEEN 1 AND 500);
-- (condition is already limited to new | like_new | good | fair since 002.)

-- One row per category + condition in a donation.
ALTER TABLE donation_items
  ADD CONSTRAINT donation_items_category_condition_key UNIQUE (donation_id, category_id, condition);

-- A CHECK cannot look at another table, so a trigger enforces "active category".
CREATE FUNCTION donation_items_require_active_category() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM categories WHERE id = NEW.category_id AND active) THEN
    RAISE EXCEPTION 'Category % is not active', NEW.category_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'donation_items_active_category';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER donation_items_active_category
  BEFORE INSERT OR UPDATE OF category_id ON donation_items
  FOR EACH ROW EXECUTE FUNCTION donation_items_require_active_category();

-- ── Collection requests ─────────────────────────────────────────────────────
ALTER TABLE collection_requests
  ADD COLUMN responded_at  TIMESTAMPTZ,
  ADD COLUMN response_note TEXT CHECK (char_length(response_note) <= 500);

-- Requests the NGO never answered in time are closed as 'expired'.
ALTER TABLE collection_requests DROP CONSTRAINT collection_requests_status_check;
ALTER TABLE collection_requests
  ADD CONSTRAINT collection_requests_status_check
  CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled', 'expired'));

-- Only one ACTIVE (pending or accepted) request per donation.
CREATE UNIQUE INDEX collection_requests_one_active_per_donation
  ON collection_requests (donation_id) WHERE status IN ('pending', 'accepted');

-- NGO inbox: "my requests with this status, newest first".
CREATE INDEX collection_requests_org_status_idx ON collection_requests (org_id, status, created_at DESC);

-- ── Status history ──────────────────────────────────────────────────────────
-- Reason (reject / cancel) or note (accept) given with the change.
ALTER TABLE status_history
  ADD COLUMN reason TEXT CHECK (char_length(reason) <= 500);
-- status_history (donation_id, created_at) is already indexed since 002
-- (status_history_donation_id_idx).
