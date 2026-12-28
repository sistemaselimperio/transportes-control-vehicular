import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Only for the self-hosted Docker image (Dokploy); on Vercel NEXT_OUTPUT is unset and the default output stays.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // Shared reads opt in with `'use cache'` (in-memory, no remote handler); see src/lib/cache-tags.ts.
  cacheComponents: true,
  // Kept at the pre-existing prefetch behavior; flipping it is a separate decision.
  partialPrefetching: false,
  experimental: {
    serverActions: {
      // Files are up to 4 MB (MAX_FILE_BYTES); the limit counts multipart overhead too.
      bodySizeLimit: "4.5mb",
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // `frame-ancestors 'self'`, not X-Frame-Options DENY: the petty-cash viewer frames same-origin attachments.
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // No includeSubDomains: the parent domain may host other apps that are not ours to force.
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          // Camera stays allowed: inspection forms take photos from the phone.
          { key: "Permissions-Policy", value: "microphone=(), geolocation=(), payment=()" },
        ],
      },
      {
        // The login's footage never changes in place: replace it under a new file name.
        source: "/login/:file(pasture.*)",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }],
      },
    ];
  },
  async redirects() {
    // The maintenance placeholder became the logbook; keep old links (and their query) working.
    return [
      { source: "/mantenimiento", destination: "/bitacora", permanent: true },
      // Petty cash moved from /caja-menor to /caja.
      { source: "/caja-menor/:path*", destination: "/caja/:path*", permanent: true },
      { source: "/caja-menor", destination: "/caja", permanent: true },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
