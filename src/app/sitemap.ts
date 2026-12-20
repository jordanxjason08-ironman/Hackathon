import type { MetadataRoute } from "next";
import { todayISO } from "@/lib/dates";
import { directoryEvents, eventImage, eventPath, guidePath, guides, homeUrl, siteUrl } from "@/lib/search";
import { readCache } from "@/lib/store";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const { events } = readCache(), today = todayISO();
  const listings = directoryEvents(events, today);
  return [
    { url: homeUrl },
    ...guides.filter(g => directoryEvents(listings, today, g.slug).length)
      .map(g => ({ url: siteUrl + guidePath(g.slug) })),
    ...listings.map(event => {
      const image = eventImage(event);
      return { url: siteUrl + eventPath(event.id), images: image?.startsWith(siteUrl + "/") ? [image] : undefined };
    }),
  ];
}
