import { BLESSING_EFFECTS, BLESSING_THEMES, PERSONALITIES, PRESET_AMOUNTS_NAIRA, REQUEST_STYLES } from "./blessing-options";
import type { BlessingErrors, NewBlessingInput } from "./blessing-types";
import { values } from "./options";
import { oneOf, text, type Rule } from "./validation";

export const BLESSING_LIMITS = { name: 60, location: 60, messageMin: 10, messageMax: 600 } as const;

const subsetOf = (label: string, allowed: readonly (string | number)[], max: number): Rule => (raw) => {
  if (raw === undefined || raw === null) return { value: [] };
  if (!Array.isArray(raw)) return { error: `${label} must be a list` };
  if (raw.length > max) return { error: `Too many ${label}` };
  if (!raw.every((x) => allowed.includes(x as never))) return { error: `Invalid ${label}` };
  return { value: [...new Set(raw)] };
};

const bool = (fallback: boolean): Rule => (raw) => {
  if (raw === undefined) return { value: fallback };
  if (typeof raw !== "boolean") return { error: "Must be true or false" };
  return { value: raw };
};

const RULES: Record<keyof NewBlessingInput, Rule> = {
  displayName: text("Display name", BLESSING_LIMITS.name, true),
  location: text("Location", BLESSING_LIMITS.location, false),
  personality: oneOf("personality", values(PERSONALITIES)),
  requestStyle: oneOf("request style", values(REQUEST_STYLES)),
  requestMessage: text("Message", BLESSING_LIMITS.messageMax, true, BLESSING_LIMITS.messageMin),
  theme: oneOf("theme", values(BLESSING_THEMES)),
  effects: subsetOf("effects", values(BLESSING_EFFECTS), BLESSING_EFFECTS.length),
  givingEnabled: bool(true),
  suggestedAmounts: (raw) =>
    raw === undefined ? { value: [...PRESET_AMOUNTS_NAIRA] } : subsetOf("amounts", PRESET_AMOUNTS_NAIRA, PRESET_AMOUNTS_NAIRA.length)(raw),
};

export const BLESSING_STEP_FIELDS: Record<1 | 2 | 3 | 4, (keyof NewBlessingInput)[]> = {
  1: ["displayName", "location", "personality"],
  2: ["requestStyle", "requestMessage"],
  3: ["theme", "effects"],
  4: ["givingEnabled", "suggestedAmounts"],
};

export function validateBlessingStep(step: 1 | 2 | 3 | 4, draft: Record<string, unknown>): BlessingErrors {
  const errors: BlessingErrors = {};
  for (const f of BLESSING_STEP_FIELDS[step]) {
    const r = RULES[f](draft[f]);
    if (r.error) errors[f] = r.error;
  }
  return errors;
}

export function validateBlessing(input: unknown, only?: (keyof NewBlessingInput)[]):
  | { ok: true; value: NewBlessingInput }
  | { ok: false; errors: BlessingErrors } {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, errors: { displayName: "Request body must be a JSON object" } };
  }
  const src = input as Record<string, unknown>;
  const errors: BlessingErrors = {};
  const out: Record<string, unknown> = {};
  for (const f of (only ?? (Object.keys(RULES) as (keyof NewBlessingInput)[]))) {
    const r = RULES[f](src[f]);
    if (r.error) errors[f] = r.error;
    else if (r.value !== undefined) out[f] = r.value;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: out as unknown as NewBlessingInput };
}
