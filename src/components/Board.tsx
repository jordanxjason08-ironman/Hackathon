"use client";

import { useSearchParams } from "next/navigation";
import type { CacheFile } from "@/lib/types";
import { getHomeView } from "@/lib/discovery";
import { useEventRefresh } from "./calendar/useEventRefresh";
import { CalendarBoard } from "./CalendarBoard";
import { DiscoveryBoard } from "./discovery/DiscoveryBoard";

export function Board({ today, initialCache }: {
  today: string; initialCache: CacheFile;
}) {
  const search = useSearchParams();
  const feed = useEventRefresh(initialCache);
  return getHomeView(search) === "discovery" ? <DiscoveryBoard today={today} feed={feed} /> : <CalendarBoard today={today} feed={feed} />;
}
