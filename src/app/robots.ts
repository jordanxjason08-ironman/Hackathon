import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/search";

export default function robots(): MetadataRoute.Robots {
  const base = new URL(siteUrl).pathname.replace(/\/$/, "");
  return {
    rules: { userAgent: "*", allow: base + "/", disallow: [base + "/api/refresh", base + "/api/visit"] },
    sitemap: siteUrl + "/sitemap.xml",
  };
}
