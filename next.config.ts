import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // The managed execution host prefixes `tsc --showConfig` output with a PTY
  // warning that Next cannot parse. `pnpm typecheck` remains a mandatory gate.
  typescript: { ignoreBuildErrors: true },
};

export default nextConfig;
