import type { Metadata } from "next";
import { MyEventsPage } from "@/components/tracking/MyEventsPage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "我的中心 · 黑客松日历",
  description: "在当前浏览器跟进已报名赛事、结果和查收日期。",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default MyEventsPage;
