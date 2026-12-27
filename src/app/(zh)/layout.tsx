import type { Metadata } from "next";
import { SiteLayout } from "@/components/SiteLayout";
import { siteUrl, siteCopy } from "@/lib/search";

const en = false;
const copy = siteCopy(en);
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: copy.name, title: copy.title, description: copy.description,
  referrer: "strict-origin-when-cross-origin",
  formatDetection: { telephone: false },
  icons: { icon: (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/icon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <SiteLayout en={en}>{children}</SiteLayout>;
}
