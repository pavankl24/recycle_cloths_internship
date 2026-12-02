-- 003: Notifications, complaints and ratings.

CREATE TABLE notifications (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  message    TEXT NOT NULL CHECK (char_length(message) BETWEEN 1 AND 500),
  read       BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Serves "my unread notifications, newest first".
CREATE INDEX notifications_user_id_idx ON notifications (user_id, read, created_at DESC);

CREATE TABLE complaints (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  donation_id UUID NOT NULL REFERENCES donations (id) ON DELETE CASCADE,
  raised_by   UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  description TEXT NOT NULL CHECK (char_length(description) BETWEEN 1 AND 2000),
  status      TEXT NOT NULL DEFAULT 'open'
                CHECK (status IN ('open', 'in_review', 'resolved', 'dismissed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX complaints_donation_id_idx ON complaints (donation_id);
CREATE INDEX complaints_status_idx ON complaints (status);

-- One rating per donation, given by its donor.
CREATE TABLE ratings (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  donation_id UUID NOT NULL UNIQUE REFERENCES donations (id) ON DELETE CASCADE,
  donor_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  score       SMALLINT NOT NULL CHECK (score BETWEEN 1 AND 5),
  comment     TEXT CHECK (char_length(comment) <= 1000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ratings_donor_id_idx ON ratings (donor_id);
