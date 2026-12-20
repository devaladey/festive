-- Uploaded audio now has two kinds: short voice messages and custom background music.
ALTER TABLE voice_notes ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'voice' CHECK (kind IN ('voice', 'music'));
-- For music: when the uploader ticked "I own this or have permission to use it".
ALTER TABLE voice_notes ADD COLUMN IF NOT EXISTS rights_confirmed_at timestamptz;
-- Takedown: set by scripts/takedown.ts; the file is then served as 410 Gone.
ALTER TABLE voice_notes ADD COLUMN IF NOT EXISTS removed_at timestamptz;
-- Music may be up to 120 s (voice stays capped at 45 s by the API).
ALTER TABLE voice_notes DROP CONSTRAINT IF EXISTS voice_notes_duration_ms_check;
ALTER TABLE voice_notes ADD CONSTRAINT voice_notes_duration_ms_check CHECK (duration_ms BETWEEN 500 AND 180000);

ALTER TABLE greetings ADD COLUMN IF NOT EXISTS custom_music_id uuid REFERENCES voice_notes(id);

-- "Report this greeting" submissions from recipients.
CREATE TABLE IF NOT EXISTS reports (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  greeting_slug text NOT NULL,
  reason        text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reports_slug_idx ON reports (greeting_slug);
