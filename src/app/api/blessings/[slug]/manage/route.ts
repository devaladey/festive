import { handleBlessingManage } from "@/lib/api-blessing";
import { getBlessingRepo } from "@/lib/container";
export const runtime = "nodejs";
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  return handleBlessingManage((await params).slug, req, { blessings: getBlessingRepo() });
}
