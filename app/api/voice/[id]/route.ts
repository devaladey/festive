import { getVoiceRepo } from "@/lib/container";
import { handleVoiceGet } from "@/lib/voice";
export const runtime = "nodejs";
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleVoiceGet((await params).id, req, { voices: getVoiceRepo() });
}
