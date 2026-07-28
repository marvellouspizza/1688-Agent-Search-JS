import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingIncludes: {
    "/api/sourcing": ["./skills/**/*.md"],
  },
};

export default nextConfig;
