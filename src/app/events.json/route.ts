import { eventFeed } from "@/lib/feeds";

export const dynamic = "force-dynamic";
export function GET() { return eventFeed(false); }
