import { CUSTOM_MUSIC } from "./domain/options";
import { getSeason } from "./domain/season";
import { generateSlug, isValidSlug } from "./domain/slug";
import type { FieldErrors, Greeting } from "./domain/types";
import { validateGreeting } from "./domain/validation";
import { SlugTakenError, type GreetingRepository } from "./repo/types";
import type { VoiceRepository } from "./repo/voice-types";

export interface Deps {
  repo: GreetingRepository;
  voices?: VoiceRepository;
  now?: () => Date;
  newSlug?: () => string;
}

const MAX_SLUG_ATTEMPTS = 5;

export type CreateOutcome =
  | { ok: true; greeting: Greeting }
  | { ok: false; errors: FieldErrors };

export async function createGreeting(input: unknown, deps: Deps): Promise<CreateOutcome> {
  const v = validateGreeting(input);
  if (!v.ok) return v;

  for (const [field, kind, label] of [["voiceNoteId", "voice", "voice message"], ["customMusicId", "music", "music track"]] as const) {
    const id = v.value[field];
    if (!id) continue;
    const meta = await deps.voices?.meta(id);
    if (!meta || meta.removed || meta.kind !== kind) return { ok: false, errors: { [field]: `That ${label} wasn't found. Please add it again.` } };
    if (meta.claimed) return { ok: false, errors: { [field]: `That ${label} is already used by another greeting.` } };
  }

  const now = (deps.now ?? (() => new Date()))();
  const season = getSeason(now);
  const newSlug = deps.newSlug ?? generateSlug;

  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
    try {
      const greeting = await deps.repo.insert({ ...v.value, slug: newSlug(), season, createdAt: now });
      for (const id of [greeting.voiceNoteId, greeting.customMusicId]) if (id) await deps.voices?.claim(id, greeting.slug).catch(() => {});
      return { ok: true, greeting };
    } catch (err) {
      if (!(err instanceof SlugTakenError)) throw err;
    }
  }
  throw new Error(`Could not allocate a unique slug after ${MAX_SLUG_ATTEMPTS} attempts`);
}

/** Look up a greeting for a recipient. Malformed slugs never reach the database. */
export async function openGreeting(slug: string, deps: Deps, countView = true): Promise<Greeting | null> {
  if (!isValidSlug(slug)) return null;
  const g = await deps.repo.findBySlug(slug);
  if (!g) return null;
  if (countView) {
    // Analytics must never break the recipient's experience.
    await deps.repo.recordView(slug, (deps.now ?? (() => new Date()))()).catch(() => {});
  }
  return g;
}

/** Fields safe to send to a browser: no internal id, no view analytics. */
export function toPublic(g: Greeting) {
  const { id: _id, viewCount: _v, firstOpenedAt: _f, createdAt, voiceNoteId, customMusicId, ...rest } = g;
  const musicUrl = customMusicId ? `/api/voice/${customMusicId}` : g.music !== "none" && g.music !== CUSTOM_MUSIC ? `/audio/${g.music}.mp3` : undefined;
  return {
    ...rest, voiceUrl: voiceNoteId ? `/api/voice/${voiceNoteId}` : undefined, musicUrl,
    hasUploadedAudio: Boolean(voiceNoteId || customMusicId), createdAt: createdAt.toISOString(),
  };
}
export type PublicGreeting = ReturnType<typeof toPublic>;
