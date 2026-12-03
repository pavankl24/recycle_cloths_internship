-- 007: Phase 4 — pickup scheduling, collection, distribution, ratings and
-- typed notifications. All timestamps are TIMESTAMPTZ (stored in UTC);
-- the API and UI show them in Asia/Kolkata.

-- ── Slot proposals ──────────────────────────────────────────────────────────
CREATE TABLE slot_proposals (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  donation_id    UUID NOT NULL REFERENCES donations (id) ON DELETE CASCADE,
  proposed_by    UUID REFERENCES users (id) ON DELETE SET NULL,
  proposed_role  TEXT NOT NULL CHECK (proposed_role IN ('donor', 'ngo')),
  -- 'initial' before the first schedule, 'reschedule' to move an agreed slot.
  kind           TEXT NOT NULL DEFAULT 'initial' CHECK (kind IN ('initial', 'reschedule')),
  slot_start     TIMESTAMPTZ NOT NULL,
  slot_end       TIMESTAMPTZ NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'accepted', 'declined', 'superseded')),
  note           TEXT CHECK (char_length(note) <= 500),
  -- Why the pickup is being moved (reschedule proposals only).
  reason         TEXT CHECK (char_length(reason) <= 500),
  decline_reason TEXT CHECK (char_length(decline_reason) <= 500),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at   TIMESTAMPTZ,
  CHECK (slot_end > slot_start),
  CHECK (kind = 'initial' OR reason IS NOT NULL)
);

-- At most one pending proposal per donation (proposing again supersedes it).
CREATE UNIQUE INDEX slot_proposals_one_pending
  ON slot_proposals (donation_id) WHERE status = 'pending';
CREATE INDEX slot_proposals_donation_idx ON slot_proposals (donation_id, created_at);

-- ── Donations: schedule and outcome ─────────────────────────────────────────
ALTER TABLE donations
  ADD COLUMN scheduled_start      TIMESTAMPTZ,
  ADD COLUMN scheduled_end        TIMESTAMPTZ,
  ADD COLUMN reschedule_count     SMALLINT NOT NULL DEFAULT 0 CHECK (reschedule_count BETWEEN 0 AND 3),
  ADD COLUMN collected_at         TIMESTAMPTZ,
  ADD COLUMN distributed_at       TIMESTAMPTZ,
  ADD COLUMN collected_note       TEXT CHECK (char_length(collected_note) <= 500),
  ADD COLUMN distribution_note    TEXT CHECK (char_length(distribution_note) <= 500),
  ADD COLUMN beneficiaries_helped INTEGER CHECK (beneficiaries_helped BETWEEN 0 AND 100000),
  -- Job bookkeeping: each alert is claimed once by setting these.
  ADD COLUMN reminder_sent_at     TIMESTAMPTZ,
  ADD COLUMN missed_alert_sent_at TIMESTAMPTZ,
  ADD COLUMN rate_nudge_sent_at   TIMESTAMPTZ,
  ADD CONSTRAINT donations_schedule_chk
    CHECK ((scheduled_start IS NULL) = (scheduled_end IS NULL) AND (scheduled_end IS NULL OR scheduled_end > scheduled_start)),
  ADD CONSTRAINT donations_scheduled_has_slot_chk
    CHECK (status <> 'SCHEDULED' OR scheduled_start IS NOT NULL);

-- Jobs: upcoming / overdue pickups and finished donations.
CREATE INDEX donations_scheduled_start_idx ON donations (scheduled_start) WHERE status = 'SCHEDULED';
CREATE INDEX donations_distributed_at_idx ON donations (distributed_at) WHERE status = 'DISTRIBUTED';

-- ── Notifications: type and donation ────────────────────────────────────────
-- (link exists since 004; (user_id, read, created_at DESC) is indexed since 003.)
ALTER TABLE notifications
  ADD COLUMN type        TEXT NOT NULL DEFAULT 'general' CHECK (char_length(type) <= 40),
  ADD COLUMN donation_id UUID REFERENCES donations (id) ON DELETE SET NULL;

CREATE INDEX notifications_donation_idx ON notifications (donation_id) WHERE donation_id IS NOT NULL;
-- Fast unread badge: count(*) over this partial index.
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE NOT read;

-- ── Ratings ─────────────────────────────────────────────────────────────────
-- (ratings exists since 003: one per donation, score 1–5.)
