import { randomUUID } from "node:crypto";
import type { Blessing, Contribution, NewBlessing, NewContribution } from "../domain/blessing-types";
import type { BlessingPatch, BlessingRepository, BlessingStats } from "./blessing-types";
import { SlugTakenError } from "./types";

export class MemoryBlessingRepository implements BlessingRepository {
  private pages = new Map<string, Blessing>();
  private contribs = new Map<string, Contribution>();
  constructor(private maxPages = 20_000, private maxContributions = 100_000) {}

  async insert(b: NewBlessing) {
    if (this.pages.has(b.slug)) throw new SlugTakenError();
    const row: Blessing = { ...b, id: randomUUID(), status: "active", updatedAt: b.createdAt };
    this.pages.set(b.slug, row);
    while (this.pages.size > this.maxPages) {
      const [oldSlug, old] = this.pages.entries().next().value!;
      this.pages.delete(oldSlug);
      for (const [ref, c] of this.contribs) if (c.blessingId === old.id) this.contribs.delete(ref);
    }
    return structuredClone(row);
  }
  async findBySlug(slug: string) { const r = this.pages.get(slug); return r ? structuredClone(r) : null; }
  async findById(id: string) { const r = [...this.pages.values()].find((p) => p.id === id); return r ? structuredClone(r) : null; }
  async update(slug: string, patch: BlessingPatch, at: Date) {
    const r = this.pages.get(slug);
    if (!r) return null;
    Object.assign(r, patch, { updatedAt: at });
    return structuredClone(r);
  }

  async createContribution(c: NewContribution) {
    const row: Contribution = { ...c, id: randomUUID(), currency: "NGN", status: "pending", confirmedAt: null };
    if ([...this.contribs.values()].some((x) => x.reference === c.reference)) throw new Error("duplicate reference");
    this.contribs.set(row.reference, row);
    while (this.contribs.size > this.maxContributions) this.contribs.delete(this.contribs.keys().next().value!);
    return structuredClone(row);
  }
  async findContribution(reference: string) { const r = this.contribs.get(reference); return r ? structuredClone(r) : null; }
  async markConfirmed(reference: string, at: Date) {
    const r = this.contribs.get(reference);
    if (!r || r.status === "confirmed") return null;
    r.status = "confirmed"; r.confirmedAt = at;
    return structuredClone(r);
  }
  async markFailed(reference: string) {
    const r = this.contribs.get(reference);
    if (!r || r.status !== "pending") return null;
    r.status = "failed";
    return structuredClone(r);
  }
  async stats(blessingId: string): Promise<BlessingStats> {
    const ok = [...this.contribs.values()].filter((c) => c.blessingId === blessingId && c.status === "confirmed");
    return { confirmedCount: ok.length, confirmedKobo: ok.reduce((n, c) => n + c.amountKobo, 0) };
  }
}
