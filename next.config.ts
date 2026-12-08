import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Static export only (SPEC 2.1): no API routes, Server Actions, middleware or ISR.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
