import { handleContributionStatus } from "@/lib/api-blessing";
import { getBlessingRepo, getPayments } from "@/lib/container";
export const runtime = "nodejs";
export async function GET(_req: Request, { params }: { params: Promise<{ reference: string }> }) {
  return handleContributionStatus((await params).reference, { blessings: getBlessingRepo(), payments: getPayments() });
}
