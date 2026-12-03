-- Phase 6 performance pass (docs/PERFORMANCE.md has the before/after plans).
--
-- The KPI, breakdown and admin-monitor queries look up, for each donation,
-- "when did it first/last reach status X" and "how many items does it have".
-- With only (donation_id, created_at) on status_history and (donation_id) on
-- donation_items, each lookup read every history row / item row of the
-- donation from the table. These indexes answer both from the index alone.

-- min/max(created_at) for (donation_id, to_status), and EXISTS checks.
CREATE INDEX IF NOT EXISTS status_history_donation_status_idx
  ON status_history (donation_id, to_status, created_at);

-- sum(quantity) per donation as an index-only scan. Replaces the plain
-- (donation_id) index, which this one covers.
CREATE INDEX IF NOT EXISTS donation_items_donation_quantity_idx
  ON donation_items (donation_id) INCLUDE (quantity);
DROP INDEX IF EXISTS donation_items_donation_id_idx;
