-- Greetings created through the 6-step wizard. No accounts: a greeting is
-- addressed only by its unguessable share slug.
CREATE TABLE IF NOT EXISTS greetings (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug             text NOT NULL UNIQUE,
  recipient_name   text NOT NULL,
  sender_name      text NOT NULL,
  relationship     text NOT NULL,
  relationship_note text,
  nickname         text,
  style            text NOT NULL,
  message          text NOT NULL,
  music            text NOT NULL DEFAULT 'none',
  theme            text NOT NULL,
  opening          text NOT NULL,
  effect           text NOT NULL DEFAULT 'none',
  intensity        text NOT NULL DEFAULT 'balanced',
  surprise_message text,
  season           text NOT NULL CHECK (season IN ('christmas', 'odun')),
  view_count       integer NOT NULL DEFAULT 0,
  first_opened_at  timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS greetings_created_at_idx ON greetings (created_at DESC);
