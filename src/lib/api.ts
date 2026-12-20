import { originOf } from "./http";
import { createGreeting, openGreeting, toPublic, type Deps } from "./service";

const MAX_BODY_BYTES = 20_000;
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** POST /api/greetings */
export async function handleCreate(req: Request, deps: Deps): Promise<Response> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return json({ error: "Request too large" }, 413);

  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return json({ error: "Could not read request body" }, 400);
  }
  if (raw.length > MAX_BODY_BYTES) return json({ error: "Request too large" }, 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Body must be valid JSON" }, 400);
  }

  const result = await createGreeting(body, deps);
  if (!result.ok) return json({ error: "Validation failed", fields: result.errors }, 422);

  const slug = result.greeting.slug;
  const origin = originOf(req);
  return json({ slug, url: `${origin}/g/${slug}` }, 201);
}

/** GET /api/greetings/:slug */
export async function handleGet(slug: string, deps: Deps): Promise<Response> {
  const g = await openGreeting(slug, deps, false);
  if (!g) return json({ error: "Greeting not found" }, 404);
  return json(toPublic(g));
}
