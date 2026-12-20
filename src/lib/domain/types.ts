import type { CUSTOM_MUSIC, EFFECTS, INTENSITIES, MUSIC, OPENINGS, RELATIONSHIPS, STYLES, THEMES } from "./options";

type V<T extends readonly { value: string }[]> = T[number]["value"];

export type Season = "christmas" | "odun";

export interface NewGreetingInput {
  recipientName: string;
  senderName: string;
  relationship: V<typeof RELATIONSHIPS>;
  relationshipNote?: string;
  nickname?: string;
  style: V<typeof STYLES>;
  message: string;
  /** A built-in track, "none", or "custom" when the sender uploaded their own (see customMusicId). */
  music: V<typeof MUSIC> | typeof CUSTOM_MUSIC;
  theme: V<typeof THEMES>;
  opening: V<typeof OPENINGS>;
  effect: V<typeof EFFECTS>;
  intensity: V<typeof INTENSITIES>;
  surpriseMessage?: string;
  /** Id of a recorded voice note uploaded via /api/voice (optional). */
  voiceNoteId?: string;
  /** Id of an uploaded background track. When set, `music` is "custom". */
  customMusicId?: string;
}

/** What gets persisted: the validated input plus server-assigned fields. */
export interface NewGreeting extends NewGreetingInput {
  slug: string;
  season: Season;
  createdAt: Date;
}

export interface Greeting extends NewGreeting {
  id: string;
  viewCount: number;
  firstOpenedAt: Date | null;
}

export type FieldErrors = Partial<Record<keyof NewGreetingInput, string>>;
export type Result<T> = { ok: true; value: T } | { ok: false; errors: FieldErrors };
