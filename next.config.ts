import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // `next dev -H 0.0.0.0` allows localhost, not 127.0.0.1. Without this,
  // the dev client (including HMR) refuses to hydrate on 127.0.0.1.
  allowedDevOrigins: ["127.0.0.1"],
  devIndicators: false,
  serverExternalPackages: ["@meteora-ag/dlmm", "@solana/web3.js", "@coral-xyz/anchor"],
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
