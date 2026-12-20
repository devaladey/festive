import { handleHealth } from "@/lib/api-health";
import { isDurable, paymentsStatus, storageMode } from "@/lib/container";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = () => handleHealth({ storage: storageMode(), durable: isDurable(), ai: !!process.env.ANTHROPIC_API_KEY, payments: paymentsStatus() });
