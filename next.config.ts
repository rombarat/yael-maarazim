import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite (local database) ships WebAssembly that must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
  // These routes read the seed files (and the schema) at runtime.
  outputFileTracingIncludes: {
    "/api/cron/reset-demo": ["./seed/**/*"],
    "/api/setup": ["./seed/**/*", "./db/schema.sql"],
    "/api/add-new": ["./seed/**/*"],
    "/api/admin/catalog-update": ["./seed/**/*"],
    "/api/copy-db": ["./db/schema.sql"],
  },
  // Serve photos as they are: Vercel's free image-resizing quota (5,000 a month) ran out on Dec 16
  // and every new size after that failed, so product photos stopped showing.
  images: { unoptimized: true },
};

export default nextConfig;
