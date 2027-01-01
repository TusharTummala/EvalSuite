import type { NextConfig } from "next";

// The browser only ever talks to Next.js (same origin); /api/* is proxied to the Rust backend.
// This keeps the HttpOnly session cookie first-party and the frontend away from MongoDB.
const backend = process.env.BACKEND_URL ?? "http://localhost:8080";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
};

export default nextConfig;
