export interface InitializeInput {
  reference: string;
  amountKobo: number;
  email: string;
  callbackUrl: string;
  metadata?: Record<string, string>;
}

export type VerifyResult =
  | { status: "success"; amountKobo: number; currency: string }
  | { status: "failed" }
  | { status: "pending" };

/** Result of authenticating a webhook delivery. */
export type WebhookParse =
  | { valid: false }
  | { valid: true; event: { type: "success"; reference: string; amountKobo: number; currency: string } | { type: "ignored" } };

export interface PaymentProvider {
  readonly name: string;
  initialize(i: InitializeInput): Promise<{ checkoutUrl: string }>;
  /** Authenticate (signature) and decode a webhook. Must be done on the RAW body. */
  parseWebhook(rawBody: string, signature: string | null): WebhookParse;
  /** Ask the provider directly. Used to reconcile when a webhook is late or missed. */
  verify(reference: string): Promise<VerifyResult>;
}
