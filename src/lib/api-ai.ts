import { BLESSING_LIMITS } from "./domain/blessing-validation";
import { PERSONALITIES, REQUEST_STYLES } from "./domain/blessing-options";
import { RELATIONSHIPS, STYLES, values } from "./domain/options";
import { getSeason } from "./domain/season";
import { blessingTemplate, draftMessage } from "./domain/templates";
import { LIMITS, oneOf, text } from "./domain/validation";
import { writeMessage, type AiInput } from "./ai/messages";
import type { AiClient } from "./ai/client";
import { clientIp, json, readJson } from "./http";
import type { SlidingWindowLimiter } from "./rate-limit";

export interface AiDeps { ai: AiClient | null; limiter: SlidingWindowLimiter; now?: () => Date }

const mode = oneOf("mode", ["generate", "improve"]);
const NOTES = text("Notes", 200, false);

type FieldRules = Record<string, (raw: unknown) => { value?: unknown; error?: string }>;
const greetingRules = (improve: boolean): FieldRules => ({
  recipientName: text("Recipient name", LIMITS.name, true), senderName: text("Your name", LIMITS.name, true),
  relationship: oneOf("relationship", values(RELATIONSHIPS)), style: oneOf("style", values(STYLES)),
  nickname: text("Nickname", LIMITS.nickname, false), notes: NOTES,
  draft: text("Draft", LIMITS.messageMax, improve, LIMITS.messageMin),
});
const blessingRules = (improve: boolean): FieldRules => ({
  displayName: text("Display name", BLESSING_LIMITS.name, true), location: text("Location", BLESSING_LIMITS.location, false),
  personality: oneOf("personality", values(PERSONALITIES)), requestStyle: oneOf("request style", values(REQUEST_STYLES)),
  notes: NOTES, draft: text("Draft", BLESSING_LIMITS.messageMax, improve, BLESSING_LIMITS.messageMin),
});

function parse(body: unknown): { ok: true; input: AiInput } | { ok: false; fields: Record<string, string> } {
  const src = (typeof body === "object" && body && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  const m = mode(src.mode);
  if (m.error) return { ok: false, fields: { mode: m.error } };
  if (src.kind !== "greeting" && src.kind !== "blessing") return { ok: false, fields: { kind: "kind must be greeting or blessing" } };
  const rules = (src.kind === "greeting" ? greetingRules : blessingRules)(m.value === "improve");
  const fields: Record<string, string> = {};
  const out: Record<string, unknown> = { kind: src.kind, mode: m.value };
  for (const [k, rule] of Object.entries(rules)) {
    const r = rule(src[k]);
    if (r.error) fields[k] = r.error; else if (r.value !== undefined) out[k] = r.value;
  }
  return Object.keys(fields).length ? { ok: false, fields } : { ok: true, input: out as unknown as AiInput };
}

/** POST /api/ai/message */
export async function handleAiMessage(req: Request, deps: AiDeps): Promise<Response> {
  const limit = deps.limiter.check(clientIp(req));
  if (!limit.ok) return json({ error: "Too many requests. Please wait a moment." }, 429, { "Retry-After": String(limit.retryAfterSec) });

  const body = await readJson(req, 8_000);
  if (!body.ok) return body.res;
  const p = parse(body.body);
  if (!p.ok) return json({ error: "Validation failed", fields: p.fields }, 422);

  const season = getSeason((deps.now ?? (() => new Date()))());
  const i = p.input;
  const result = await writeMessage(deps.ai, i, season, () =>
    i.kind === "greeting"
      ? draftMessage({ recipientName: i.recipientName, senderName: i.senderName, nickname: i.nickname, style: i.style as any }, season)
      : blessingTemplate(i, season));
  if ("error" in result) return json({ error: "AI is unavailable right now. You can keep writing it yourself." }, 503);
  return json(result);
}
