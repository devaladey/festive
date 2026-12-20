-- Voice notes recorded in the wizard. Stored in Postgres (bytea) to keep slice 2 free of
-- external storage; capped at ~1.5 MB / 45 s by the API. Move to object storage when volume grows.
CREATE TABLE IF NOT EXISTS voice_notes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mime         text NOT NULL,
  duration_ms  integer NOT NULL CHECK (duration_ms BETWEEN 500 AND 60000),
  bytes        bytea NOT NULL,
  greeting_slug text,                       -- set once a greeting claims it
  created_at   timestamptz NOT NULL DEFAULT now()
);
-- Lets a cleanup job find recordings that were never attached to a published greeting.
CREATE INDEX IF NOT EXISTS voice_notes_orphans_idx ON voice_notes (created_at) WHERE greeting_slug IS NULL;

ALTER TABLE greetings ADD COLUMN IF NOT EXISTS voice_note_id uuid REFERENCES voice_notes(id);

-- "Do Christmas for Me!" blessing pages. Owned through a private edit token (only its hash is stored).
CREATE TABLE IF NOT EXISTS blessing_pages (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              text NOT NULL UNIQUE,
  edit_token_hash   text NOT NULL,
  display_name      text NOT NULL,
  location          text,
  personality       text NOT NULL,
  request_style     text NOT NULL,
  request_message   text NOT NULL,
  theme             text NOT NULL,
  effects           text[] NOT NULL DEFAULT '{}',
  giving_enabled    boolean NOT NULL DEFAULT true,
  suggested_amounts integer[] NOT NULL DEFAULT '{2000,5000,10000,20000}',  -- naira
  status            text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  season            text NOT NULL CHECK (season IN ('christmas', 'odun')),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

-- One row per checkout attempt. Only the payment provider's confirmation moves it to 'confirmed'.
CREATE TABLE IF NOT EXISTS contributions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blessing_id   uuid NOT NULL REFERENCES blessing_pages(id),
  reference     text NOT NULL UNIQUE,
  amount_kobo   bigint NOT NULL CHECK (amount_kobo > 0),
  currency      text NOT NULL DEFAULT 'NGN',
  provider      text NOT NULL,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'failed')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  confirmed_at  timestamptz
);
CREATE INDEX IF NOT EXISTS contributions_blessing_idx ON contributions (blessing_id, status);
