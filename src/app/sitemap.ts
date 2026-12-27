import type { MetadataRoute } from "next";
import { todayISO } from "@/lib/dates";
import { directoryEvents, eventImage, eventPath, guidePath, guides, languages, siteUrl } from "@/lib/search";
import { readCache } from "@/lib/store";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const { events } = readCache(), today = todayISO();
  const listings = directoryEvents(events, today);
  const pair = (path: string, image?: string) => {
    const variants = languages(path);
    return [variants["zh-CN"], variants.en].map(url => ({
      url, alternates: { languages: variants },
      images: image?.startsWith(siteUrl + "/") ? [image] : undefined,
    }));
  };
  return [
    ...pair(""),
    ...guides.filter(g => directoryEvents(listings, today, g.slug).length)
      .flatMap(g => pair(guidePath(g.slug))),
    ...listings.flatMap(event => pair(eventPath(event.id), eventImage(event))),
  ];
}
