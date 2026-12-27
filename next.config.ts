import type { NextConfig } from "next";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Keep canonical and language links in the initial head for non-JS readers.
  htmlLimitedBots: /.*/,
  ...(basePath ? { basePath } : {}),
};

export default nextConfig;
