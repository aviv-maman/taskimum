import type { NextConfig } from "next";

const config: NextConfig = {
  experimental: { agentFeedback: false, agentUpgrade: "security", strictRouteTypes: true },
  async headers() {
    return [
      {
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
        source: "/:path*",
      },
    ];
  },
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  turbopack: { resolveAlias: { "next-intl/config": "./src/i18n/request.ts" } },
  typedRoutes: true,
};

export default config;
