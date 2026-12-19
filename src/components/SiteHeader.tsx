"use client";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { getHomeView, getViewHref } from "@/lib/discovery";

function Navigation({ active, browse = "/", calendar = "/?view=calendar" }: { active?: "discovery" | "calendar"; browse?: string; calendar?: string }) {
  return <>
    <Link className="brand" href={active === "calendar" ? browse : "/"} aria-label="黑客松日历首页"><svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M6 5h6v9h8V5h6v22h-6v-9h-8v9H6z" fill="currentColor" /></svg><span>黑客松日历</span></Link>
    <nav className="discovery-nav" aria-label="主要导航"><Link href={browse} aria-current={active === "discovery" ? "page" : undefined}>发现赛事</Link><Link href={calendar} aria-current={active === "calendar" ? "page" : undefined}>截止日历</Link></nav>
  </>;
}

function CurrentNavigation() {
  const pathname = usePathname(), search = useSearchParams();
  const active = pathname === "/" ? getHomeView(search) === "discovery" ? "discovery" : "calendar" : undefined;
  return <Navigation active={active} browse={getViewHref(search, "discovery")} calendar={getViewHref(search, "calendar")} />;
}

export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="site-header discovery-wrap">
      <Suspense fallback={<Navigation />}><CurrentNavigation /></Suspense>
      <div className="header-right"><span className="free-note">免费开放 · 无需登录</span><Link className="header-stats" href="/stats" aria-current={pathname === "/stats" ? "page" : undefined}>流量看板</Link></div>
    </header>
  );
}
