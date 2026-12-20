import { handleContributionStart } from "@/lib/api-blessing";
import { getBlessingRepo, getPayments } from "@/lib/container";
export const runtime = "nodejs";
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  return handleContributionStart((await params).slug, req, { blessings: getBlessingRepo(), payments: getPayments() });
}
