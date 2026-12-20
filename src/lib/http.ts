export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** Public origin for links we hand out. Set APP_URL behind proxies; falls back to the request URL. */
export function originOf(req: Request): string {
  return (process.env.APP_URL ?? new URL(req.url).origin).replace(/\/$/, "");
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || req.headers.get("x-real-ip") || "unknown";
}

export type JsonRead = { ok: true; body: unknown } | { ok: false; res: Response };

/** Read a JSON body with a hard size cap (declared and actual). */
export async function readJson(req: Request, maxBytes: number): Promise<JsonRead> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return { ok: false, res: json({ error: "Request too large" }, 413) };
  let raw: string;
  try { raw = await req.text(); } catch { return { ok: false, res: json({ error: "Could not read request body" }, 400) }; }
  if (raw.length > maxBytes) return { ok: false, res: json({ error: "Request too large" }, 413) };
  try { return { ok: true, body: JSON.parse(raw) }; } catch { return { ok: false, res: json({ error: "Body must be valid JSON" }, 400) }; }
}
