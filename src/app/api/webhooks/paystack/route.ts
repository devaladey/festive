import { handlePaystackWebhook } from "@/lib/api-blessing";
import { getBlessingRepo, getPayments } from "@/lib/container";
export const runtime = "nodejs";
export const POST = (req: Request) => handlePaystackWebhook(req, { blessings: getBlessingRepo(), payments: getPayments() });
