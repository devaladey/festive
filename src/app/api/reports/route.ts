import { handleReport } from "@/lib/api-report";
import { getRepo, getReportLimiter, getReportRepo } from "@/lib/container";
export const runtime = "nodejs";
export const POST = (req: Request) => handleReport(req, { reports: getReportRepo(), greetings: getRepo(), limiter: getReportLimiter() });
