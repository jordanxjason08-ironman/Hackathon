import { clients, githubService } from "@/lib/github";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const handle = githubService(clients(), process.env.HACKATHON_SITE_URL || "https://hackathon.51winwin.com");
async function route(req: Request, ctx: { params: Promise<{ action: string }> }) {
  return handle(req, (await ctx.params).action);
}
export { route as GET, route as POST };
