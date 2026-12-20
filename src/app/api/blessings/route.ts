import { handleBlessingCreate } from "@/lib/api-blessing";
import { getBlessingRepo } from "@/lib/container";
export const runtime = "nodejs";
export const POST = (req: Request) => handleBlessingCreate(req, { blessings: getBlessingRepo() });
