import { Suspense } from "react";
import { Board } from "@/components/Board";
import { StructuredData } from "@/components/StructuredData";
import { todayISO } from "@/lib/dates";
import { readCache } from "@/lib/store";
import { homeDescription, homeTitle, pageMeta, siteName, homeUrl, siteUrl } from "@/lib/search";

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  // The canonical landing page is shared by controls, temporary searches and dialogs.
  const index = !Object.keys(query).some(key => ["q", "event", "n", "month", "day", "cp", "wp"].includes(key));
  return pageMeta("", homeTitle, homeDescription, undefined, index);
}

export default function HomePage() {
  const cache = readCache();
  return <>
    <StructuredData graph={[
      { "@type": "WebSite", "@id": homeUrl + "#website", url: homeUrl, name: siteName, inLanguage: "zh-CN", description: homeDescription },
      { "@type": "CollectionPage", url: homeUrl, name: homeTitle, inLanguage: "zh-CN", isPartOf: { "@id": homeUrl + "#website" }, description: homeDescription,
        hasPart: { "@type": "CollectionPage", name: "赛事目录", url: siteUrl + "/events" } },
    ]} />
    <Suspense fallback={<main className="loading-workspace" id="main-content" aria-busy="true"><p role="status">正在加载黑客松日历…</p><div className="loading-block" aria-hidden="true" /></main>}>
      <Board today={todayISO()} initialCache={cache} />
    </Suspense>
  </>;
}
