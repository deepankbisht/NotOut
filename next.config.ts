import type {NextConfig} from "next";

const config: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["piscina", "pg", "@redis/client"],
  outputFileTracingIncludes: {
    "/seasons/*/match/*": ["./data/ipl-scorecards/*.json"],
    "/squads/*": ["./data/ipl-season-players.json"],
  },
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    return [{source: "/:path*", headers: [
      {key: "X-Content-Type-Options", value: "nosniff"},
      {key: "Referrer-Policy", value: "strict-origin-when-cross-origin"},
      {key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()"},
      {key: "X-Frame-Options", value: "DENY"},
      {key: "Cross-Origin-Resource-Policy", value: "same-origin"},
      {key: "Cross-Origin-Opener-Policy", value: "same-origin"},
      {key: "Strict-Transport-Security", value: "max-age=31536000"},
    ]}, {source: "/api/:path*", headers: [
      {key: "X-Robots-Tag", value: "noindex, nofollow"},
      {key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"},
    ]}];
  },
};

export default config;
