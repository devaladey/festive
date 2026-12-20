import type { Queryable } from "./postgres";
import type { AudioKind, VoiceMeta, VoiceNote, VoiceRepository } from "./voice-types";

export const VOICE_INSERT_SQL = "INSERT INTO voice_notes (kind, mime, duration_ms, bytes, created_at, rights_confirmed_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id";
export const VOICE_GET_SQL = "SELECT id, kind, mime, duration_ms, bytes, greeting_slug, removed_at FROM voice_notes WHERE id = $1";
export const VOICE_META_SQL = "SELECT id, kind, mime, duration_ms, greeting_slug, removed_at FROM voice_notes WHERE id = $1";
export const VOICE_CLAIM_SQL = "UPDATE voice_notes SET greeting_slug = $2 WHERE id = $1 AND greeting_slug IS NULL AND removed_at IS NULL RETURNING id";
export const VOICE_REMOVE_SQL = "UPDATE voice_notes SET removed_at = $2 WHERE id = $1 AND removed_at IS NULL RETURNING id";

const meta = (r: Record<string, any>): VoiceMeta => ({
  id: r.id, kind: r.kind, mime: r.mime, durationMs: r.duration_ms, claimed: r.greeting_slug != null, removed: r.removed_at != null,
});

export class PostgresVoiceRepository implements VoiceRepository {
  constructor(private readonly db: Queryable) {}
  async insert(v: { kind: AudioKind; mime: string; durationMs: number; bytes: Buffer; createdAt: Date; rightsConfirmedAt?: Date }) {
    const { rows } = await this.db.query(VOICE_INSERT_SQL, [v.kind, v.mime, v.durationMs, v.bytes, v.createdAt, v.rightsConfirmedAt ?? null]);
    return { id: rows[0].id as string };
  }
  async get(id: string): Promise<VoiceNote | null> {
    const { rows } = await this.db.query(VOICE_GET_SQL, [id]);
    return rows[0] ? { ...meta(rows[0]), bytes: rows[0].bytes } : null;
  }
  async meta(id: string) {
    const { rows } = await this.db.query(VOICE_META_SQL, [id]);
    return rows[0] ? meta(rows[0]) : null;
  }
  async claim(id: string, slug: string) {
    const { rows } = await this.db.query(VOICE_CLAIM_SQL, [id, slug]);
    return rows.length === 1;
  }
  async remove(id: string, at: Date) {
    const { rows } = await this.db.query(VOICE_REMOVE_SQL, [id, at]);
    return rows.length === 1;
  }
}
