import { Board } from "@/components/Board";
import { StructuredData } from "@/components/StructuredData";
import { todayISO } from "@/lib/dates";
import { readCache } from "@/lib/store";
import { pageMeta, siteCopy, itemList, canIndex } from "@/lib/search";
import { parseDiscoveryQuery, selectDiscoveryEvents } from "@/lib/discovery";

export type HomeProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function homeMeta({ searchParams }: HomeProps, en: boolean) {
  const query = await searchParams;
  const copy = siteCopy(en);
  const index = Object.keys(query).every((key) => /^(utm_\w+|ref|gclid|fbclid)$/.test(key));
  return pageMeta("", copy.title, copy.description, undefined, index, en);
}

export function Home({ en = false, showGraph = true }: { en?: boolean; showGraph?: boolean } = {}) {
  const cache = readCache(),
    today = todayISO();
  const copy = siteCopy(en);
  const initial = parseDiscoveryQuery(new URLSearchParams());
  const featured = selectDiscoveryEvents(cache.events, initial.filters, initial.time, initial.sort, today)
    .slice(0, initial.limit)
    .filter((e) => canIndex(e, today));
  return (
    <>
      {showGraph && (
        <StructuredData
          graph={[
            {
              "@type": "WebSite",
              "@id": copy.root + "#website",
              url: copy.root,
              name: copy.name,
              alternateName: siteCopy(!en).name,
              inLanguage: copy.lang,
              description: copy.description,
            },
            {
              "@type": "CollectionPage",
              url: copy.root,
              name: copy.title,
              inLanguage: copy.lang,
              isPartOf: { "@id": copy.root + "#website" },
              description: copy.description,
              mainEntity: itemList(featured, en),
              hasPart: {
                "@type": "CollectionPage",
                name: en ? "Directory" : "赛事目录",
                url: copy.root + (en ? "/events" : "events"),
              },
            },
          ]}
        />
      )}
      <Board today={today} initialCache={cache} />
    </>
  );
}
