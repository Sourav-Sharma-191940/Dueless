import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A self-contained server build, so the production image does not need node_modules.
  output: "standalone",
};

export default nextConfig;
