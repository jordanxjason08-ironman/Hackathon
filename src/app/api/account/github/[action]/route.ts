import { clients, githubService, repo } from "@/lib/github";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const handle = githubService(clients(), process.env.HACKATHON_SITE_URL || "https://hackathon.51winwin.com");
// The invitation uses public metadata only. Coalesce concurrent requests and back off on failures.
let stars: Promise<number | null> | undefined;
let refreshAt = 0;
async function publicStars() {
  try {
    const response = await fetch("https://api.github.com/repos/" + repo, {
      headers: { "User-Agent": "HackathonCalendar" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return null;
    const { stargazers_count: count, full_name } = await response.json();
    return full_name === repo && Number.isSafeInteger(count) && count >= 0 ? count : null;
  } catch {
    return null;
  }
}
async function route(req: Request, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  if (action === "stars" && req.method === "GET") {
    if (!stars || Date.now() >= refreshAt) {
      refreshAt = Date.now() + 15 * 60_000;
      stars = publicStars().then((value) => {
        if (value === null) refreshAt = Date.now() + 120_000;
        return value;
      });
    }
    return Response.json(
      { stars: await stars },
      { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } },
    );
  }
  return handle(req, action);
}
export { route as GET, route as POST };
