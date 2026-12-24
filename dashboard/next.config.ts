import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

// Repo root (npm workspace): node_modules and packages/* live there.
const workspaceRoot = fileURLToPath(new URL("..", import.meta.url));

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  transpilePackages: ["@life/domain", "@life/ui", "@life/sms-parser"],
  serverExternalPackages: ["@electric-sql/pglite", "pdfkit", "exceljs"],
  // The account statement PDF reads its font files from disk.
  outputFileTracingIncludes: {
    "/api/v1/statements": ["./assets/fonts/**"],
    "/api/v1/public/statement": ["./assets/fonts/**"],
  },
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingRoot: workspaceRoot,
  // The iPhone app's web build (tracker-app, exported to public/app) is a single-page app:
  // every /app path that is not a file serves its index.html.
  async headers() {
    return [
      {
        // Lets the service worker at /app/sw.js control /app itself, and never serves a stale one.
        source: "/app/sw.js",
        headers: [
          { key: "Service-Worker-Allowed", value: "/app" },
          { key: "Cache-Control", value: "no-cache" },
        ],
      },
    ];
  },
  async rewrites() {
    return { beforeFiles: [], afterFiles: [], fallback: [{ source: "/app/:path*", destination: "/app/index.html" }] };
  },
  turbopack: {
    root: workspaceRoot,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
