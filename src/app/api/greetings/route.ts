import { handleCreate } from "@/lib/api";
import { getRepo, getVoiceRepo } from "@/lib/container";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return handleCreate(req, { repo: getRepo(), voices: getVoiceRepo() });
}
