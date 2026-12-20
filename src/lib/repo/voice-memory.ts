import { randomUUID } from "node:crypto";
import type { AudioKind, VoiceMeta, VoiceNote, VoiceRepository } from "./voice-types";

type Row = VoiceNote & { slug?: string; rightsConfirmedAt?: Date };

/**
 * In-memory audio store. Bounded by total bytes so a public site can't be pushed out of memory:
 * when full, the oldest never-published recordings go first, then the oldest published ones.
 */
export class MemoryVoiceRepository implements VoiceRepository {
  private rows = new Map<string, Row>();
  private bytes = 0;
  constructor(private maxBytes = 150 * 1024 * 1024) {}

  async insert(v: { kind: AudioKind; mime: string; durationMs: number; bytes: Buffer; createdAt: Date; rightsConfirmedAt?: Date }) {
    const id = randomUUID();
    this.rows.set(id, { id, kind: v.kind, mime: v.mime, durationMs: v.durationMs, bytes: Buffer.from(v.bytes), claimed: false, removed: false, rightsConfirmedAt: v.rightsConfirmedAt });
    this.bytes += v.bytes.length;
    this.evict(id);
    return { id };
  }
  private evict(keep: string) {
    for (const wantClaimed of [false, true]) {
      for (const [id, r] of this.rows) {
        if (this.bytes <= this.maxBytes) return;
        if (id !== keep && r.claimed === wantClaimed) this.drop(id);
      }
    }
  }
  private drop(id: string) { const r = this.rows.get(id); if (r) { this.bytes -= r.bytes.length; this.rows.delete(id); } }
  get totalBytes() { return this.bytes; }

  async get(id: string): Promise<VoiceNote | null> { return this.rows.get(id) ?? null; }
  async meta(id: string): Promise<VoiceMeta | null> {
    const r = this.rows.get(id);
    return r ? { id: r.id, kind: r.kind, mime: r.mime, durationMs: r.durationMs, claimed: r.claimed, removed: r.removed } : null;
  }
  async claim(id: string, slug: string) {
    const r = this.rows.get(id);
    if (!r || r.claimed || r.removed) return false;
    r.claimed = true; r.slug = slug;
    return true;
  }
  async remove(id: string) {
    const r = this.rows.get(id);
    if (!r) return false;
    r.removed = true;
    this.bytes -= r.bytes.length; r.bytes = Buffer.alloc(0); // free the memory, keep the tombstone so it answers 410
    return true;
  }
}
