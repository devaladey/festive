import { randomUUID } from "node:crypto";
import type { Greeting, NewGreeting } from "../domain/types";
import { SlugTakenError, type GreetingRepository } from "./types";

/** In-memory twin of the Postgres repository: dev fallback and test double. */
export class MemoryGreetingRepository implements GreetingRepository {
  private bySlug = new Map<string, Greeting>();
  /** Bounded so a public in-memory deployment can't grow without limit; oldest greetings drop first. */
  constructor(private maxRecords = 20_000) {}

  async insert(g: NewGreeting): Promise<Greeting> {
    if (this.bySlug.has(g.slug)) throw new SlugTakenError();
    const row: Greeting = { ...g, id: randomUUID(), viewCount: 0, firstOpenedAt: null };
    this.bySlug.set(g.slug, row);
    while (this.bySlug.size > this.maxRecords) this.bySlug.delete(this.bySlug.keys().next().value!);
    return structuredClone(row);
  }

  async findBySlug(slug: string): Promise<Greeting | null> {
    const row = this.bySlug.get(slug);
    return row ? structuredClone(row) : null;
  }

  async recordView(slug: string, at: Date): Promise<void> {
    const row = this.bySlug.get(slug);
    if (!row) return;
    row.viewCount += 1;
    row.firstOpenedAt ??= at;
  }
}
