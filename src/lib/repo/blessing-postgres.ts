import type { Blessing, Contribution, NewBlessing, NewContribution } from "../domain/blessing-types";
import type { Queryable } from "./postgres";
import type { BlessingPatch, BlessingRepository, BlessingStats } from "./blessing-types";
import { SlugTakenError } from "./types";

const B_COLS = [
  "slug", "edit_token_hash", "display_name", "location", "personality", "request_style", "request_message",
  "theme", "effects", "giving_enabled", "suggested_amounts", "season", "created_at", "updated_at",
] as const;
export const B_INSERT_SQL = `INSERT INTO blessing_pages (${B_COLS.join(", ")})
VALUES (${B_COLS.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING *`;
export const B_FIND_SQL = "SELECT * FROM blessing_pages WHERE slug = $1";
export const B_FIND_ID_SQL = "SELECT * FROM blessing_pages WHERE id = $1";
export const C_INSERT_SQL = `INSERT INTO contributions (blessing_id, reference, amount_kobo, provider, created_at)
VALUES ($1, $2, $3, $4, $5) RETURNING *`;
export const C_FIND_SQL = "SELECT * FROM contributions WHERE reference = $1";
export const C_CONFIRM_SQL = `UPDATE contributions SET status = 'confirmed', confirmed_at = $2
WHERE reference = $1 AND status <> 'confirmed' RETURNING *`;
export const C_FAIL_SQL = "UPDATE contributions SET status = 'failed' WHERE reference = $1 AND status = 'pending' RETURNING *";
export const STATS_SQL = `SELECT count(*)::int AS n, COALESCE(sum(amount_kobo), 0)::bigint AS total
FROM contributions WHERE blessing_id = $1 AND status = 'confirmed'`;

// Patch field -> column. Only these can ever appear in a dynamic UPDATE (never user-supplied keys).
const PATCH_COLUMNS: Record<keyof BlessingPatch, string> = {
  displayName: "display_name", location: "location", personality: "personality", requestStyle: "request_style",
  requestMessage: "request_message", theme: "theme", effects: "effects", givingEnabled: "giving_enabled",
  suggestedAmounts: "suggested_amounts", status: "status",
};

export function buildUpdate(slug: string, patch: BlessingPatch, at: Date): { text: string; values: unknown[] } {
  const sets: string[] = [];
  const values: unknown[] = [slug];
  for (const key of Object.keys(PATCH_COLUMNS) as (keyof BlessingPatch)[]) {
    if (!(key in patch)) continue;
    values.push(patch[key] ?? null);
    sets.push(`${PATCH_COLUMNS[key]} = $${values.length}`);
  }
  values.push(at);
  sets.push(`updated_at = $${values.length}`);
  return { text: `UPDATE blessing_pages SET ${sets.join(", ")} WHERE slug = $1 RETURNING *`, values };
}

export const blessingFromRow = (r: Record<string, any>): Blessing => ({
  id: r.id, slug: r.slug, editTokenHash: r.edit_token_hash, displayName: r.display_name,
  location: r.location ?? undefined, personality: r.personality, requestStyle: r.request_style,
  requestMessage: r.request_message, theme: r.theme, effects: r.effects ?? [], givingEnabled: r.giving_enabled,
  suggestedAmounts: r.suggested_amounts ?? [], status: r.status, season: r.season,
  createdAt: r.created_at, updatedAt: r.updated_at,
});

export const contributionFromRow = (r: Record<string, any>): Contribution => ({
  id: r.id, blessingId: r.blessing_id, reference: r.reference,
  amountKobo: Number(r.amount_kobo), // bigint arrives as string from pg; amounts are far below 2^53
  currency: r.currency, provider: r.provider, status: r.status, createdAt: r.created_at, confirmedAt: r.confirmed_at ?? null,
});

export class PostgresBlessingRepository implements BlessingRepository {
  constructor(private readonly db: Queryable) {}

  async insert(b: NewBlessing): Promise<Blessing> {
    try {
      const { rows } = await this.db.query(B_INSERT_SQL, [
        b.slug, b.editTokenHash, b.displayName, b.location ?? null, b.personality, b.requestStyle, b.requestMessage,
        b.theme, b.effects, b.givingEnabled, b.suggestedAmounts, b.season, b.createdAt, b.createdAt,
      ]);
      return blessingFromRow(rows[0]);
    } catch (err: any) {
      if (err?.code === "23505" && String(err.constraint ?? "").includes("slug")) throw new SlugTakenError();
      throw err;
    }
  }
  async findBySlug(slug: string) {
    const { rows } = await this.db.query(B_FIND_SQL, [slug]);
    return rows[0] ? blessingFromRow(rows[0]) : null;
  }
  async findById(id: string) {
    const { rows } = await this.db.query(B_FIND_ID_SQL, [id]);
    return rows[0] ? blessingFromRow(rows[0]) : null;
  }
  async update(slug: string, patch: BlessingPatch, at: Date) {
    const q = buildUpdate(slug, patch, at);
    const { rows } = await this.db.query(q.text, q.values);
    return rows[0] ? blessingFromRow(rows[0]) : null;
  }
  async createContribution(c: NewContribution) {
    const { rows } = await this.db.query(C_INSERT_SQL, [c.blessingId, c.reference, c.amountKobo, c.provider, c.createdAt]);
    return contributionFromRow(rows[0]);
  }
  async findContribution(reference: string) {
    const { rows } = await this.db.query(C_FIND_SQL, [reference]);
    return rows[0] ? contributionFromRow(rows[0]) : null;
  }
  async markConfirmed(reference: string, at: Date) {
    const { rows } = await this.db.query(C_CONFIRM_SQL, [reference, at]);
    return rows[0] ? contributionFromRow(rows[0]) : null;
  }
  async markFailed(reference: string) {
    const { rows } = await this.db.query(C_FAIL_SQL, [reference]);
    return rows[0] ? contributionFromRow(rows[0]) : null;
  }
  async stats(blessingId: string): Promise<BlessingStats> {
    const { rows } = await this.db.query(STATS_SQL, [blessingId]);
    return { confirmedCount: Number(rows[0].n), confirmedKobo: Number(rows[0].total) };
  }
}
