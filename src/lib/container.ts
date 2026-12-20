import { AnthropicClient } from "./ai/client";
import type { AiClient } from "./ai/client";
import { PaystackProvider } from "./payments/paystack";
import type { PaymentProvider } from "./payments/types";
import { SlidingWindowLimiter } from "./rate-limit";
import { MemoryBlessingRepository } from "./repo/blessing-memory";
import { PostgresBlessingRepository } from "./repo/blessing-postgres";
import type { BlessingRepository } from "./repo/blessing-types";
import { MemoryGreetingRepository } from "./repo/memory";
import { PostgresGreetingRepository } from "./repo/postgres";
import { MemoryReportRepository } from "./repo/report-memory";
import { PostgresReportRepository } from "./repo/report-postgres";
import type { ReportRepository } from "./repo/report-types";
import type { GreetingRepository } from "./repo/types";
import { MemoryVoiceRepository } from "./repo/voice-memory";
import { PostgresVoiceRepository } from "./repo/voice-postgres";
import type { VoiceRepository } from "./repo/voice-types";

type Slots = {
  repo?: GreetingRepository; blessings?: BlessingRepository; voices?: VoiceRepository; reports?: ReportRepository;
  aiLimiter?: SlidingWindowLimiter; reportLimiter?: SlidingWindowLimiter; warned?: Set<string>;
};
// globalThis keeps these alive across Next.js dev hot reloads (one set per server process).
const g = globalThis as unknown as { __dcfm?: Slots };
const slots = (): Slots => (g.__dcfm ??= {});

export type StorageMode = "postgres" | "memory";
/** Postgres when DATABASE_URL is set, otherwise in-memory (any environment, production included). */
export const storageMode = (): StorageMode => (process.env.DATABASE_URL ? "postgres" : "memory");
export const isDurable = () => storageMode() === "postgres";

function warnOnce(key: string, message: string) {
  const s = slots();
  (s.warned ??= new Set());
  if (s.warned.has(key)) return;
  s.warned.add(key);
  console.warn(message);
}
const warnVolatile = () =>
  process.env.NODE_ENV === "production" &&
  warnOnce("volatile", "[storage] DATABASE_URL is not set: running with IN-MEMORY storage. Data is lost on every restart and is not shared between instances. Set DATABASE_URL to use Postgres.");

function pick<T>(slot: keyof Slots, pg: (db: any) => T, mem: () => T): T {
  const s = slots() as Record<string, unknown>;
  if (s[slot]) return s[slot] as T;
  if (isDurable()) {
    const { getPool } = require("./db") as typeof import("./db");
    s[slot] = pg(getPool());
  } else {
    warnVolatile();
    s[slot] = mem();
  }
  return s[slot] as T;
}
const mbEnv = (name: string, fallback: number) => (Number(process.env[name]) > 0 ? Number(process.env[name]) : fallback) * 1024 * 1024;

export const getRepo = () => pick<GreetingRepository>("repo", (db) => new PostgresGreetingRepository(db), () => new MemoryGreetingRepository());
export const getBlessingRepo = () => pick<BlessingRepository>("blessings", (db) => new PostgresBlessingRepository(db), () => new MemoryBlessingRepository());
export const getVoiceRepo = () => pick<VoiceRepository>("voices", (db) => new PostgresVoiceRepository(db), () => new MemoryVoiceRepository(mbEnv("MEMORY_AUDIO_MAX_MB", 150)));
export const getReportRepo = () => pick<ReportRepository>("reports", (db) => new PostgresReportRepository(db), () => new MemoryReportRepository());

/**
 * Payments need durable records: a restart would forget every pending/confirmed contribution.
 * In production without Postgres they are therefore off unless ALLOW_VOLATILE_PAYMENTS=true.
 */
export function paymentsStatus(): { enabled: boolean; reason?: string } {
  if (!process.env.PAYSTACK_SECRET_KEY) return { enabled: false, reason: "PAYSTACK_SECRET_KEY is not set" };
  if (!isDurable() && process.env.NODE_ENV === "production" && process.env.ALLOW_VOLATILE_PAYMENTS !== "true") {
    return { enabled: false, reason: "Disabled because storage is in-memory. Set DATABASE_URL, or ALLOW_VOLATILE_PAYMENTS=true to accept the risk." };
  }
  return { enabled: true };
}
export function getPayments(): PaymentProvider | null {
  const st = paymentsStatus();
  if (!st.enabled) {
    if (process.env.PAYSTACK_SECRET_KEY) warnOnce("payments", `[payments] ${st.reason}`);
    return null;
  }
  if (!isDurable()) warnOnce("payments-volatile", "[payments] Accepting payments with in-memory storage: contributions are forgotten on restart.");
  return new PaystackProvider(process.env.PAYSTACK_SECRET_KEY!);
}
/** Claude when ANTHROPIC_API_KEY is set; otherwise "generate" falls back to templates. */
export function getAi(): AiClient | null {
  return process.env.ANTHROPIC_API_KEY
    ? new AnthropicClient({ apiKey: process.env.ANTHROPIC_API_KEY, model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5" })
    : null;
}
export const getAiLimiter = () => (slots().aiLimiter ??= new SlidingWindowLimiter(8, 10 * 60_000));       // 8 per 10 min per IP
export const getReportLimiter = () => (slots().reportLimiter ??= new SlidingWindowLimiter(5, 60 * 60_000)); // 5 per hour per IP

export function setRepoForTests(repo: GreetingRepository | undefined) { slots().repo = repo; }
export function resetContainerForTests() { g.__dcfm = {}; }
