import type { Greeting, NewGreeting } from "../domain/types";

export class SlugTakenError extends Error {
  constructor() {
    super("slug already taken");
    this.name = "SlugTakenError";
  }
}

export interface GreetingRepository {
  /** Insert a greeting. Must throw SlugTakenError on a duplicate slug. */
  insert(g: NewGreeting): Promise<Greeting>;
  findBySlug(slug: string): Promise<Greeting | null>;
  /** Count a view and stamp first_opened_at the first time. No-op for unknown slugs. */
  recordView(slug: string, at: Date): Promise<void>;
}
