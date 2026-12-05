import type { NextConfig } from "next";
import path from "path";
const nextConfig: NextConfig = {
  turbopack: {
    root: path.join(__dirname),
  },
  assetPrefix:
    process.env.NODE_ENV === 'production'
      ? 'https://studyhive.tremaz.dev'
      : undefined,
  allowedDevOrigins: ['studyhive.tremaz.dev', 'tremaz.dev'],
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
};
export default nextConfig;
