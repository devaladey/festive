import { createHmac, timingSafeEqual } from "node:crypto";
import type { InitializeInput, PaymentProvider, VerifyResult, WebhookParse } from "./types";

type Fetch = typeof fetch;
const BASE = "https://api.paystack.co";

export class PaystackProvider implements PaymentProvider {
  readonly name = "paystack";
  constructor(private secretKey: string, private fetchImpl: Fetch = fetch, private baseUrl = BASE) {
    if (!secretKey) throw new Error("PAYSTACK_SECRET_KEY is required");
  }

  private async call(path: string, init: RequestInit = {}) {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${this.secretKey}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(10_000),
    });
    const body: any = await res.json().catch(() => null);
    if (!res.ok || !body?.status) throw new Error(`Paystack ${path} failed (${res.status}): ${body?.message ?? "no body"}`);
    return body.data;
  }

  async initialize(i: InitializeInput) {
    const data = await this.call("/transaction/initialize", {
      method: "POST",
      body: JSON.stringify({
        email: i.email, amount: i.amountKobo, currency: "NGN", reference: i.reference,
        callback_url: i.callbackUrl, metadata: i.metadata ?? {},
      }),
    });
    if (typeof data?.authorization_url !== "string") throw new Error("Paystack returned no authorization_url");
    return { checkoutUrl: data.authorization_url as string };
  }

  parseWebhook(rawBody: string, signature: string | null): WebhookParse {
    if (!signature) return { valid: false };
    const expected = createHmac("sha512", this.secretKey).update(rawBody).digest("hex");
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(signature.trim().toLowerCase(), "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return { valid: false };
    let evt: any;
    try { evt = JSON.parse(rawBody); } catch { return { valid: true, event: { type: "ignored" } }; }
    if (evt?.event === "charge.success" && typeof evt.data?.reference === "string" && Number.isInteger(evt.data?.amount)) {
      return { valid: true, event: { type: "success", reference: evt.data.reference, amountKobo: evt.data.amount, currency: String(evt.data.currency ?? "") } };
    }
    return { valid: true, event: { type: "ignored" } };
  }

  async verify(reference: string): Promise<VerifyResult> {
    const data = await this.call(`/transaction/verify/${encodeURIComponent(reference)}`);
    switch (data?.status) {
      case "success":
        return { status: "success", amountKobo: Number(data.amount), currency: String(data.currency ?? "") };
      case "failed":
      case "abandoned":
      case "reversed":
        return { status: "failed" };
      default:
        return { status: "pending" }; // ongoing, pending, queued, processing
    }
  }
}
