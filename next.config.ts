import type { NextConfig } from "next";

// cacheComponents is off on purpose: every screen here is live data polled from
// API routes, and keeping hidden routes mounted (Activity) would keep a Live
// voice session and the mic open after navigating away.
const nextConfig: NextConfig = {
  output: "standalone",
  // The dev badge sits over the bottom-left button on phones.
  devIndicators: false,
  outputFileTracingRoot: __dirname,
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
