import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The route reads these at run time, so a deployment has to include them.
  outputFileTracingIncludes: { "/api/briefing": ["./data/cache/*.json"] },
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
