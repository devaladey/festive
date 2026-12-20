import { handleAiMessage } from "@/lib/api-ai";
import { getAi, getAiLimiter } from "@/lib/container";
export const runtime = "nodejs";
export const POST = (req: Request) => handleAiMessage(req, { ai: getAi(), limiter: getAiLimiter() });
