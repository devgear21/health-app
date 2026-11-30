import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Lets the dev server hand its assets to pages opened through a trusted tunnel address.
  allowedDevOrigins: (process.env.TRUSTED_ORIGINS ?? "").split(",").map((entry) => entry.trim()).filter(Boolean).map((entry) => new URL(entry).hostname),
  // The managed execution host prefixes `tsc --showConfig` output with a PTY
  // warning that Next cannot parse. `pnpm typecheck` remains a mandatory gate.
  typescript: { ignoreBuildErrors: true },
  async headers() {
    return [
      {
        // Browsers must always re-check the service worker so new versions take over on the next visit.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
