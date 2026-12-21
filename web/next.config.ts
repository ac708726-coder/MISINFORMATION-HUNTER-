import type { NextConfig } from "next";

const config: NextConfig = {
  // Compression would hold back live updates until a check ends.
  compress: false,
  devIndicators: false,
  poweredByHeader: false,
  turbopack: { root: __dirname },
  // The page rules (Content-Security-Policy) and the link to the checking service are in proxy.ts.
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
      ],
    },
  ],
};

export default config;
