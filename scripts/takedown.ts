// Takes down an uploaded audio file (voice or music) after a report:  npm run takedown -- <audio-id>
// The file is then served as 410 Gone. Find the id in the greeting's voice_note_id / custom_music_id.
import { Pool } from "pg";

async function main() {
  const id = process.argv[2];
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Usage: npm run takedown -- <audio-uuid>");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const r = await pool.query("UPDATE voice_notes SET removed_at = now() WHERE id = $1 AND removed_at IS NULL RETURNING id", [id]);
  console.log(r.rowCount ? `Removed ${id}` : `Nothing to remove (unknown id or already removed)`);
  await pool.end();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
