import type { Greeting, NewGreeting } from "../domain/types";
import { SlugTakenError, type GreetingRepository } from "./types";

/** The slice of pg.Pool we use, so tests can pass a fake. */
export interface Queryable {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, any>[] }>;
}

const COLUMNS = [
  "slug", "recipient_name", "sender_name", "relationship", "relationship_note",
  "nickname", "style", "message", "music", "theme", "opening", "effect",
  "intensity", "surprise_message", "season", "created_at", "voice_note_id", "custom_music_id",
] as const;

export const INSERT_SQL = `INSERT INTO greetings (${COLUMNS.join(", ")})
VALUES (${COLUMNS.map((_, i) => `$${i + 1}`).join(", ")})
RETURNING *`;
export const FIND_SQL = "SELECT * FROM greetings WHERE slug = $1";
export const VIEW_SQL = `UPDATE greetings
SET view_count = view_count + 1, first_opened_at = COALESCE(first_opened_at, $2)
WHERE slug = $1`;

function toRow(g: NewGreeting): unknown[] {
  return [
    g.slug, g.recipientName, g.senderName, g.relationship, g.relationshipNote ?? null,
    g.nickname ?? null, g.style, g.message, g.music, g.theme, g.opening, g.effect,
    g.intensity, g.surpriseMessage ?? null, g.season, g.createdAt, g.voiceNoteId ?? null, g.customMusicId ?? null,
  ];
}

export function fromRow(r: Record<string, any>): Greeting {
  return {
    id: r.id,
    slug: r.slug,
    recipientName: r.recipient_name,
    senderName: r.sender_name,
    relationship: r.relationship,
    relationshipNote: r.relationship_note ?? undefined,
    nickname: r.nickname ?? undefined,
    style: r.style,
    message: r.message,
    music: r.music,
    theme: r.theme,
    opening: r.opening,
    effect: r.effect,
    intensity: r.intensity,
    surpriseMessage: r.surprise_message ?? undefined,
    voiceNoteId: r.voice_note_id ?? undefined,
    customMusicId: r.custom_music_id ?? undefined,
    season: r.season,
    viewCount: r.view_count,
    firstOpenedAt: r.first_opened_at ?? null,
    createdAt: r.created_at,
  };
}

const UNIQUE_VIOLATION = "23505";

export class PostgresGreetingRepository implements GreetingRepository {
  constructor(private readonly db: Queryable) {}

  async insert(g: NewGreeting): Promise<Greeting> {
    try {
      const { rows } = await this.db.query(INSERT_SQL, toRow(g));
      return fromRow(rows[0]);
    } catch (err: any) {
      if (err?.code === UNIQUE_VIOLATION && String(err.constraint ?? "").includes("slug")) {
        throw new SlugTakenError();
      }
      throw err;
    }
  }

  async findBySlug(slug: string): Promise<Greeting | null> {
    const { rows } = await this.db.query(FIND_SQL, [slug]);
    return rows[0] ? fromRow(rows[0]) : null;
  }

  async recordView(slug: string, at: Date): Promise<void> {
    await this.db.query(VIEW_SQL, [slug, at]);
  }
}
