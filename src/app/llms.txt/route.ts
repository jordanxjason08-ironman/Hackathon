import { guideFeed } from "@/lib/feeds";

export const dynamic = "force-dynamic";
export function GET() { return guideFeed(false); }
