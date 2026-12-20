import { handleBlessingGet, handleBlessingUpdate } from "@/lib/api-blessing";
import { getBlessingRepo } from "@/lib/container";
export const runtime = "nodejs";
type Ctx = { params: Promise<{ slug: string }> };
export async function GET(_req: Request, { params }: Ctx) { return handleBlessingGet((await params).slug, { blessings: getBlessingRepo() }); }
export async function PATCH(req: Request, { params }: Ctx) { return handleBlessingUpdate((await params).slug, req, { blessings: getBlessingRepo() }); }
