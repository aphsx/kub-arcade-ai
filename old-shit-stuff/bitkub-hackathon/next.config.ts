import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false, // the dev badge sat on top of the build bar
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
