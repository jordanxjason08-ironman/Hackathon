import type { Metadata } from "next";
import { VisitTracker } from "@/components/VisitTracker";
import { SiteHeader } from "@/components/SiteHeader";
import { homeTitle, homeDescription, siteName, siteUrl } from "@/lib/search";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: siteName,
  title: homeTitle,
  description: homeDescription,
  referrer: "strict-origin-when-cross-origin",
  formatDetection: { telephone: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <a className="skip-link" href="#main-content">跳到主要内容</a>
        <VisitTracker />
        <SiteHeader />
        {children}
      </body>
    </html>
  );
}
