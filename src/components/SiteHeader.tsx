"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { getHomeView, getViewHref } from "@/lib/discovery";
import { useCopy } from "./Locale";

export function SiteHeader() {
  const { en, t, path } = useCopy();
  const pathname = usePathname(),
    search = useSearchParams();
  const active = pathname === path("/") ? (getHomeView(search) === "discovery" ? "discovery" : "calendar") : undefined;
  const browse = path(getViewHref(search, "discovery"));
  const calendar = path(getViewHref(search, "calendar"));
  const alternate = en ? pathname.slice(3) || "/" : "/en" + (pathname === "/" ? "" : pathname);
  return (
    <header className="site-header discovery-wrap">
      <Link
        className="brand"
        href={active === "calendar" ? browse : path("/")}
        aria-label={t("黑客松日历首页", "Hackathon Calendar home")}
      >
        <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <path d="M6 5h6v9h8V5h6v22h-6v-9h-8v9H6z" fill="currentColor" />
        </svg>
        <span>{t("黑客松日历", "Hackathon Calendar")}</span>
      </Link>
      <nav className="discovery-nav" aria-label={t("主要导航", "Main navigation")}>
        <Link href={browse} aria-current={active === "discovery" ? "page" : undefined}>
          {t("发现赛事", "Discover")}
        </Link>
        <Link href={calendar} aria-current={active === "calendar" ? "page" : undefined}>
          {t("截止日历", "Calendar")}
        </Link>
        <Link href={path("/events")} prefetch={false} aria-current={pathname.startsWith(path("/events")) ? "page" : undefined}>
          {t("赛事目录", "Directory")}
        </Link>
        <Link href={path("/me")} prefetch={false} aria-current={pathname === path("/me") ? "page" : undefined}>
          {t("我的中心", "My events")}
        </Link>
      </nav>
      <div className="header-right">
        <span className="free-note">{t("免费开放 · 无需登录", "Free · No account needed")}</span>
        <Link
          className="language-link"
          lang={en ? "zh-CN" : "en"}
          hrefLang={en ? "zh-CN" : "en"}
          prefetch={false}
          href={alternate + (search.size ? "?" + search.toString() : "")}
        >
          {en ? "中文" : "English"}
        </Link>
      </div>
    </header>
  );
}
