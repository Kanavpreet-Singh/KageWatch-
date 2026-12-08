import path from "node:path";
import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";

const root = path.resolve(process.cwd(), "../..");

// One .env at the repository root serves both the web app and the sentinel.
// `forceReload` because Next has already loaded this app's own folder.
loadEnvConfig(root, process.env.NODE_ENV !== "production", console, true);

const config: NextConfig = {
  transpilePackages: ["@kagewatch/core", "@kagewatch/db"],
  outputFileTracingRoot: root,
  turbopack: { root },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
};

export default config;
