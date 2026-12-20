import { CUSTOM_MUSIC, EFFECTS, INTENSITIES, MUSIC, OPENINGS, RELATIONSHIPS, STYLES, THEMES, values } from "./options";
import type { FieldErrors, NewGreetingInput, Result } from "./types";

export const LIMITS = {
  name: 60,
  note: 80,
  nickname: 40,
  messageMin: 10,
  messageMax: 1500,
  surprise: 300,
} as const;

export const STEPS = [1, 2, 3, 4, 5] as const;
export type Step = (typeof STEPS)[number];

/** Which fields each wizard step owns (step 6 is the preview and owns none). */
export const STEP_FIELDS: Record<Step, (keyof NewGreetingInput)[]> = {
  1: ["recipientName", "senderName", "relationship", "relationshipNote", "nickname"],
  2: ["style"],
  3: ["message"],
  4: ["music", "voiceNoteId", "customMusicId"],
  5: ["theme", "opening", "effect", "intensity", "surpriseMessage"],
};

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidRule = (label: string): Rule => (raw) => {
  if (raw === undefined || raw === null || raw === "") return { value: undefined };
  if (typeof raw !== "string" || !UUID_RE.test(raw)) return { error: `Invalid ${label}` };
  return { value: raw.toLowerCase() };
};
export const clean = (v: unknown) => (typeof v === "string" ? v.replace(CONTROL, "").trim() : v);
export const len = (s: string) => Array.from(s).length; // count emoji as one character

export type Rule = (raw: unknown) => { value?: unknown; error?: string };

export const text = (label: string, max: number, required: boolean, min = 1): Rule => (raw) => {
  const v = clean(raw);
  if (v === undefined || v === null || v === "") {
    return required ? { error: `${label} is required` } : { value: undefined };
  }
  if (typeof v !== "string") return { error: `${label} must be text` };
  if (len(v) < min) return { error: `${label} must be at least ${min} characters` };
  if (len(v) > max) return { error: `${label} must be ${max} characters or fewer` };
  return { value: v };
};

export const oneOf = (label: string, allowed: readonly string[], fallback?: string): Rule => (raw) => {
  if ((raw === undefined || raw === "") && fallback) return { value: fallback };
  if (typeof raw !== "string" || !allowed.includes(raw)) return { error: `Pick a valid ${label}` };
  return { value: raw };
};

const RULES: Record<keyof NewGreetingInput, Rule> = {
  recipientName: text("Recipient name", LIMITS.name, true),
  senderName: text("Your name", LIMITS.name, true),
  relationship: oneOf("relationship", values(RELATIONSHIPS)),
  relationshipNote: text("Relationship note", LIMITS.note, false),
  nickname: text("Nickname", LIMITS.nickname, false),
  style: oneOf("style", values(STYLES)),
  message: text("Message", LIMITS.messageMax, true, LIMITS.messageMin),
  music: oneOf("music choice", [...values(MUSIC), CUSTOM_MUSIC], "none"),
  theme: oneOf("theme", values(THEMES)),
  opening: oneOf("opening", values(OPENINGS)),
  effect: oneOf("effect", values(EFFECTS), "none"),
  intensity: oneOf("intensity", values(INTENSITIES), "balanced"),
  surpriseMessage: text("Surprise ending", LIMITS.surprise, false),
  voiceNoteId: uuidRule("voice message"),
  customMusicId: uuidRule("music track"),
};

/** Validate only the fields of one wizard step (used to gate "Continue"). */
export function validateStep(step: Step, draft: Record<string, unknown>): FieldErrors {
  const errors: FieldErrors = {};
  for (const f of STEP_FIELDS[step]) {
    const r = RULES[f](draft[f]);
    if (r.error) errors[f] = r.error;
  }
  return errors;
}

/** Validate a full greeting. Unknown keys are dropped, values are trimmed/normalised. */
export function validateGreeting(input: unknown): Result<NewGreetingInput> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, errors: { recipientName: "Request body must be a JSON object" } };
  }
  const src = input as Record<string, unknown>;
  const errors: FieldErrors = {};
  const out: Record<string, unknown> = {};
  for (const f of Object.keys(RULES) as (keyof NewGreetingInput)[]) {
    const r = RULES[f](src[f]);
    if (r.error) errors[f] = r.error;
    else if (r.value !== undefined) out[f] = r.value;
  }
  // An uploaded track implies music "custom"; "custom" without a track is not a real choice.
  if (out.customMusicId) out.music = CUSTOM_MUSIC;
  else if (out.music === CUSTOM_MUSIC) errors.music = "Upload your track again, or choose one of ours";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: out as unknown as NewGreetingInput };
}
