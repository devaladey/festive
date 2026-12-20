import { handleGet } from "@/lib/api";
import { getRepo } from "@/lib/container";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  return handleGet(slug, { repo: getRepo() });
}
