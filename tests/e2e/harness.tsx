// Test-only server standing in for Next.js (not installable in this sandbox). It serves the REAL
// components (bundled with esbuild, hydrated in a real browser) and the REAL handlers/services,
// over in-memory repositories. Paystack is the real adapter with a stubbed network layer.
import http from "node:http";
import { createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { build } from "esbuild";
import { renderToString } from "react-dom/server";
import { BlessingView } from "../../src/components/BlessingView";
import { GreetingExperience } from "../../src/components/GreetingExperience";
import { handleAiMessage } from "../../src/lib/api-ai";
import * as bless from "../../src/lib/api-blessing";
import { handleCreate, handleGet } from "../../src/lib/api";
import { handleReport } from "../../src/lib/api-report";
import { MemoryReportRepository } from "../../src/lib/repo/report-memory";
import type { AiClient } from "../../src/lib/ai/client";
import { getSeason } from "../../src/lib/domain/season";
import { isValidReference } from "../../src/lib/domain/blessing-ids";
import { findActiveBlessing, toPublicBlessing } from "../../src/lib/blessing-service";
import { PaystackProvider } from "../../src/lib/payments/paystack";
import { SlidingWindowLimiter } from "../../src/lib/rate-limit";
import { MemoryBlessingRepository } from "../../src/lib/repo/blessing-memory";
import { MemoryGreetingRepository } from "../../src/lib/repo/memory";
import { MemoryVoiceRepository } from "../../src/lib/repo/voice-memory";
import { openGreeting, toPublic } from "../../src/lib/service";
import { handleVoiceGet, handleVoiceUpload } from "../../src/lib/voice";

export const PAYSTACK_SECRET = "sk_test_harness";

export async function startHarness(opts: { now?: () => Date; ai?: AiClient | null; payments?: boolean } = {}) {
  const repo = new MemoryGreetingRepository();
  const blessings = new MemoryBlessingRepository();
  const voices = new MemoryVoiceRepository();
  const reports = new MemoryReportRepository();
  const reportLimiter = new SlidingWindowLimiter(100, 60_000);
  const now = opts.now ?? (() => new Date());
  const season = () => getSeason(now());
  const limiter = new SlidingWindowLimiter(100, 60_000);
  const providerStatus = new Map<string, "success" | "failed">();
  let base = "";

  const stubFetch = (async (url: any, init: any) => {
    const u = String(url);
    if (u.endsWith("/transaction/initialize")) {
      const b = JSON.parse(init.body);
      return new Response(JSON.stringify({ status: true, data: { authorization_url: `${base}/pay/${b.reference}` } }));
    }
    const ref = decodeURIComponent(u.split("/transaction/verify/")[1]);
    const c = await blessings.findContribution(ref);
    const st = providerStatus.get(ref);
    return new Response(JSON.stringify({ status: true, data: { status: st ?? "ongoing", amount: c?.amountKobo, currency: "NGN" } }));
  }) as typeof fetch;
  const payments = opts.payments === false ? null : new PaystackProvider(PAYSTACK_SECRET, stubFetch);
  const bDeps = { blessings, payments, now };

  const bundle = async (entry: string) =>
    (await build({
      stdin: { contents: entry, resolveDir: process.cwd(), loader: "tsx" },
      bundle: true, write: false, format: "iife", jsx: "automatic",
      alias: { "@": "./src" }, define: { "process.env.NODE_ENV": '"development"' },
    })).outputFiles[0].text;
  const mount = (imp: string, expr: string) => bundle(`
    import { createRoot, hydrateRoot } from "react-dom/client";
    ${imp}
    const data = document.getElementById("data") ? JSON.parse(document.getElementById("data")!.textContent!) : {};
    const root = document.getElementById("root")!;
    const el = ${expr};
    root.hasAttribute("data-ssr") ? hydrateRoot(root, el) : createRoot(root).render(el);`);

  const js = {
    greetingWizard: await mount('import { Wizard } from "@/components/Wizard";', `<Wizard season={${JSON.stringify(season())}} />`),
    blessingWizard: await mount('import { BlessingWizard } from "@/components/BlessingWizard";', `<BlessingWizard season={${JSON.stringify(season())}} />`),
    greetingView: await mount('import { GreetingExperience } from "@/components/GreetingExperience";', "<GreetingExperience greeting={data} />"),
    blessingView: await mount('import { BlessingView } from "@/components/BlessingView";', "<BlessingView blessing={data.blessing} initialRef={data.ref} />"),
    manage: await mount('import { BlessingManage } from "@/components/BlessingManage";', "<BlessingManage slug={data.slug} token={data.token} />"),
  };
  const css = readFileSync("app/globals.css", "utf8");
  const page = (body: string, script: string, data?: unknown, ssr = false) =>
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head>
     <body><main class="wrap" style="padding-bottom:64px"><div id="root"${ssr ? " data-ssr" : ""}>${body}</div></main>
     ${data === undefined ? "" : `<script id="data" type="application/json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`}<script>${script}</script></body></html>`;

  const toRequest = async (req: http.IncomingMessage, url: URL) => {
    const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers[k] = v;
    return new Request(url, { method: req.method, headers, body: ["GET", "HEAD"].includes(req.method!) ? undefined : body });
  };
  const sendRes = async (res: http.ServerResponse, r: Response) => {
    const h: Record<string, string> = {}; r.headers.forEach((v, k) => (h[k] = v));
    res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url!, `http://${req.headers.host}`);
    const p = url.pathname;
    const html = (status: number, body: string) => { res.writeHead(status, { "content-type": "text/html" }); res.end(body); };
    try {
      let m: RegExpMatchArray | null;
      // ---- static audio (Next serves /public the same way) ----
      if ((m = p.match(/^\/audio\/([a-z-]+\.mp3)$/))) {
        const file = `public/audio/${m[1]}`;
        if (!existsSync(file)) return html(404, "missing");
        const buf = readFileSync(file);
        res.writeHead(200, { "content-type": "audio/mpeg", "content-length": buf.length, "accept-ranges": "bytes" });
        return res.end(buf);
      }
      // ---- pages ----
      if (p === "/create/greeting") return html(200, page("", js.greetingWizard));
      if (p === "/create/blessing") return html(200, page("", js.blessingWizard));
      if ((m = p.match(/^\/g\/(.+)$/))) {
        const g = await openGreeting(m[1], { repo, voices, now });
        if (!g) return html(404, "<h1>We couldn't find that greeting</h1>");
        const pub = toPublic(g);
        return html(200, page(renderToString(<GreetingExperience greeting={pub} />), js.greetingView, pub, true));
      }
      if ((m = p.match(/^\/bless\/edit\/([^/]+)$/))) return html(200, page("", js.manage, { slug: m[1], token: url.searchParams.get("token") ?? "" }));
      if ((m = p.match(/^\/bless\/([^/]+)$/))) {
        const b = await findActiveBlessing(m[1], bDeps);
        if (!b) return html(404, "<h1>This festive page is unavailable</h1>");
        const ref = url.searchParams.get("ref");
        const data = { blessing: toPublicBlessing(b), ref: isValidReference(ref) ? ref : undefined };
        return html(200, page(renderToString(<BlessingView blessing={data.blessing} initialRef={data.ref} />), js.blessingView, data, true));
      }
      // ---- mock Paystack checkout ----
      if ((m = p.match(/^\/pay\/(.+)$/))) return html(200, `<h1>Mock Paystack checkout</h1><a id="pay" href="/__settle?ref=${m[1]}&ok=1">Pay</a> <a id="fail" href="/__settle?ref=${m[1]}&ok=0">Fail</a> <a id="back" href="/__settle?ref=${m[1]}&ok=pending">Leave</a>`);
      if (p === "/__settle") {
        const ref = url.searchParams.get("ref")!, ok = url.searchParams.get("ok");
        const c = await blessings.findContribution(ref);
        const page_ = c && await blessings.findById(c.blessingId);
        if (ok === "1" && c) {
          const raw = JSON.stringify({ event: "charge.success", data: { reference: ref, amount: c.amountKobo, currency: "NGN" } });
          const sig = createHmac("sha512", PAYSTACK_SECRET).update(raw).digest("hex");
          providerStatus.set(ref, "success");
          await bless.handlePaystackWebhook(new Request(`${base}/api/webhooks/paystack`, { method: "POST", body: raw, headers: { "x-paystack-signature": sig } }), bDeps);
        } else if (ok === "0") providerStatus.set(ref, "failed");
        res.writeHead(302, { location: `/bless/${page_?.slug}?ref=${ref}` }); return res.end();
      }
      // ---- API ----
      const r = await toRequest(req, url);
      if (p === "/api/greetings" && req.method === "POST") return sendRes(res, await handleCreate(r, { repo, voices, now }));
      if ((m = p.match(/^\/api\/greetings\/(.+)$/))) return sendRes(res, await handleGet(m[1], { repo, now }));
      if (p === "/api/reports" && req.method === "POST") return sendRes(res, await handleReport(r, { reports, greetings: repo, limiter: reportLimiter, now }));
      if (p === "/api/voice" && req.method === "POST") return sendRes(res, await handleVoiceUpload(r, { voices, now }));
      if ((m = p.match(/^\/api\/voice\/(.+)$/))) return sendRes(res, await handleVoiceGet(m[1], r, { voices }));
      if (p === "/api/ai/message") return sendRes(res, await handleAiMessage(r, { ai: opts.ai ?? null, limiter, now }));
      if (p === "/api/blessings" && req.method === "POST") return sendRes(res, await bless.handleBlessingCreate(r, bDeps));
      if ((m = p.match(/^\/api\/blessings\/([^/]+)\/manage$/))) return sendRes(res, await bless.handleBlessingManage(m[1], r, bDeps));
      if ((m = p.match(/^\/api\/blessings\/([^/]+)\/contributions$/))) return sendRes(res, await bless.handleContributionStart(m[1], r, bDeps));
      if ((m = p.match(/^\/api\/blessings\/([^/]+)$/))) return sendRes(res, req.method === "PATCH" ? await bless.handleBlessingUpdate(m[1], r, bDeps) : await bless.handleBlessingGet(m[1], bDeps));
      if ((m = p.match(/^\/api\/contributions\/(.+)$/))) return sendRes(res, await bless.handleContributionStatus(m[1], bDeps));
      if (p === "/api/webhooks/paystack") return sendRes(res, await bless.handlePaystackWebhook(r, bDeps));
      html(404, "not found");
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
  return { repo, blessings, voices, reports, base, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}
