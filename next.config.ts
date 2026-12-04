import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // cacheComponents / partialPrefetching are disabled: the storefront is fully
  // dynamic (per-user auth + per-query filtering), and these Next 16 PPR rules
  // conflict with libraries using crypto/Date during SSR. Classic dynamic
  // rendering fits the project and matches standard docs.
  cacheComponents: false,
  partialPrefetching: false,
  images: {
    // Product imagery is served from Picsum Photos (placeholder images).
    remotePatterns: [
      { protocol: "https", hostname: "picsum.photos" },
      { protocol: "https", hostname: "fastly.picsum.photos" },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
