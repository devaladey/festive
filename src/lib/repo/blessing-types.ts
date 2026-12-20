import type { Blessing, BlessingStatus, Contribution, NewBlessing, NewBlessingInput, NewContribution } from "../domain/blessing-types";

export type BlessingPatch = Partial<NewBlessingInput> & { status?: BlessingStatus };
export interface BlessingStats { confirmedCount: number; confirmedKobo: number }

export interface BlessingRepository {
  /** Throws SlugTakenError on a duplicate slug. */
  insert(b: NewBlessing): Promise<Blessing>;
  findBySlug(slug: string): Promise<Blessing | null>;
  findById(id: string): Promise<Blessing | null>;
  update(slug: string, patch: BlessingPatch, at: Date): Promise<Blessing | null>;

  createContribution(c: NewContribution): Promise<Contribution>;
  findContribution(reference: string): Promise<Contribution | null>;
  /** pending|failed -> confirmed, atomically. Returns null if already confirmed or unknown (idempotent). */
  markConfirmed(reference: string, at: Date): Promise<Contribution | null>;
  /** pending -> failed only. A confirmed contribution is never downgraded. */
  markFailed(reference: string): Promise<Contribution | null>;
  stats(blessingId: string): Promise<BlessingStats>;
}
