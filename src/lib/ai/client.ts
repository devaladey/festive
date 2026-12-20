export interface AiClient {
  complete(args: { system: string; user: string; maxTokens: number }): Promise<string>;
}

type Fetch = typeof fetch;

/** Minimal Anthropic Messages API client (no SDK dependency). */
export class AnthropicClient implements AiClient {
  constructor(
    private opts: { apiKey: string; model: string; fetchImpl?: Fetch; baseUrl?: string; timeoutMs?: number },
  ) {
    if (!opts.apiKey) throw new Error("ANTHROPIC_API_KEY is required");
  }
  async complete({ system, user, maxTokens }: { system: string; user: string; maxTokens: number }): Promise<string> {
    const f = this.opts.fetchImpl ?? fetch;
    const res = await f(`${this.opts.baseUrl ?? "https://api.anthropic.com"}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": this.opts.apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: this.opts.model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 20_000),
    });
    const body: any = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${body?.error?.message ?? "no body"}`);
    const text = (body?.content ?? []).filter((b: any) => b?.type === "text").map((b: any) => b.text).join("").trim();
    if (!text) throw new Error("Anthropic API returned no text");
    return text;
  }
}
