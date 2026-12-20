import { getVoiceRepo } from "@/lib/container";
import { handleVoiceUpload } from "@/lib/voice";
export const runtime = "nodejs";
export const POST = (req: Request) => handleVoiceUpload(req, { voices: getVoiceRepo() });
