import { isValidSlug } from "./domain/slug";
import { text } from "./domain/validation";
import { clientIp, json, readJson } from "./http";
import type { SlidingWindowLimiter } from "./rate-limit";
import type { GreetingRepository } from "./repo/types";
import type { ReportRepository } from "./repo/report-types";

export interface ReportDeps { reports: ReportRepository; greetings: GreetingRepository; limiter: SlidingWindowLimiter; now?: () => Date }
const reason = text("Reason", 300, true, 5);

/** POST /api/reports { slug, reason }: lets a recipient flag a greeting (e.g. an uploaded track they object to). */
export async function handleReport(req: Request, deps: ReportDeps): Promise<Response> {
  const limit = deps.limiter.check(clientIp(req));
  if (!limit.ok) return json({ error: "Too many reports. Please try again later." }, 429, { "Retry-After": String(limit.retryAfterSec) });
  const body = await readJson(req, 2_000);
  if (!body.ok) return body.res;
  const src = (typeof body.body === "object" && body.body && !Array.isArray(body.body) ? body.body : {}) as Record<string, unknown>;
  const r = reason(src.reason);
  if (r.error) return json({ error: "Validation failed", fields: { reason: r.error } }, 422);
  if (!isValidSlug(src.slug) || !(await deps.greetings.findBySlug(src.slug))) return json({ error: "Greeting not found" }, 404);
  await deps.reports.insert({ greetingSlug: src.slug, reason: r.value as string, createdAt: (deps.now ?? (() => new Date()))() });
  return json({ received: true }, 201);
}
