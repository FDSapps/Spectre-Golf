import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Course drawings imported from shapefiles can be a few megabytes.
    serverActions: { bodySizeLimit: "10mb" },
  },
};

export default nextConfig;
