import type { NextConfig } from "next";

const config: NextConfig = {
  // The Docker image runs the standalone server (see Dockerfile).
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  // Every response sends Cache-Control: no-cache (BRIEF.md section 11).
  async headers() {
    return [{ source: "/:path*", headers: [{ key: "Cache-Control", value: "no-cache" }] }];
  },
};

export default config;