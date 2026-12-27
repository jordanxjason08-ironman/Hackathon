import { rss } from "@/lib/feeds";

export const dynamic = "force-dynamic";
export function GET() { return rss(false); }
