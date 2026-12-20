import { handleProviderWebhook, applyProviderResult, createBlessing, findActiveBlessing, findOwned, getContributionStatus, startContribution, toPublicBlessing, updateBlessing, type BlessingDeps } from "./blessing-service";
import { json, originOf, readJson } from "./http";

const tokenOf = (req: Request) => req.headers.get("x-edit-token");

/** POST /api/blessings */
export async function handleBlessingCreate(req: Request, deps: BlessingDeps): Promise<Response> {
  const body = await readJson(req, 20_000);
  if (!body.ok) return body.res;
  const r = await createBlessing(body.body, deps);
  if (!r.ok) return json({ error: "Validation failed", fields: r.errors }, 422);
  const origin = originOf(req);
  const slug = r.blessing.slug;
  // The edit token is returned exactly once, here. Only its hash is stored.
  return json({ slug, url: `${origin}/bless/${slug}`, editUrl: `${origin}/bless/edit/${slug}?token=${r.editToken}`, editToken: r.editToken }, 201);
}

/** GET /api/blessings/:slug (public) */
export async function handleBlessingGet(slug: string, deps: BlessingDeps): Promise<Response> {
  const b = await findActiveBlessing(slug, deps);
  return b ? json(toPublicBlessing(b)) : json({ error: "This festive page is unavailable" }, 404);
}

/** GET /api/blessings/:slug/manage (owner): full page + totals. */
export async function handleBlessingManage(slug: string, req: Request, deps: BlessingDeps): Promise<Response> {
  const b = await findOwned(slug, tokenOf(req), deps);
  if (!b) return json({ error: "Not found" }, 404);
  const stats = await deps.blessings.stats(b.id);
  return json({ ...toPublicBlessing(b), status: b.status, confirmedCount: stats.confirmedCount, confirmedKobo: stats.confirmedKobo });
}

/** PATCH /api/blessings/:slug (owner) */
export async function handleBlessingUpdate(slug: string, req: Request, deps: BlessingDeps): Promise<Response> {
  const body = await readJson(req, 20_000);
  if (!body.ok) return body.res;
  const r = await updateBlessing(slug, tokenOf(req), body.body, deps);
  if (r.ok) return json({ ...toPublicBlessing(r.blessing), status: r.blessing.status });
  return r.reason === "invalid" ? json({ error: "Validation failed", fields: r.errors }, 422) : json({ error: "Not found" }, 404);
}

/** POST /api/blessings/:slug/contributions  { amountNaira } */
export async function handleContributionStart(slug: string, req: Request, deps: BlessingDeps): Promise<Response> {
  const body = await readJson(req, 2_000);
  if (!body.ok) return body.res;
  const amount = (body.body as any)?.amountNaira;
  const r = await startContribution(slug, amount, originOf(req), deps);
  if (r.ok) return json({ reference: r.reference, checkoutUrl: r.checkoutUrl }, 201);
  switch (r.reason) {
    case "not_found": return json({ error: "This festive page is unavailable" }, 404);
    case "giving_disabled": return json({ error: "This page isn't accepting blessings" }, 403);
    case "invalid_amount": return json({ error: r.error }, 422);
    case "payments_unavailable": return json({ error: "Payments aren't available right now" }, 503);
    default: return json({ error: "We couldn't start the payment. Please try again." }, 502);
  }
}

/** GET /api/contributions/:reference */
export async function handleContributionStatus(reference: string, deps: BlessingDeps): Promise<Response> {
  const s = await getContributionStatus(reference, deps);
  return s ? json(s) : json({ error: "Not found" }, 404);
}

/** POST /api/webhooks/paystack: must read the RAW body; the signature covers exact bytes. */
export async function handlePaystackWebhook(req: Request, deps: BlessingDeps): Promise<Response> {
  const raw = await req.text();
  const outcome = await handleProviderWebhook(raw, req.headers.get("x-paystack-signature"), deps);
  if (outcome === "unauthorized") return json({ error: "Invalid signature" }, 401);
  if (outcome === "no_provider") return json({ error: "Payments not configured" }, 503);
  return json({ received: true, outcome }); // 200 for everything authentic, so Paystack stops retrying
}
export { applyProviderResult };
