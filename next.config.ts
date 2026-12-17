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
};

export default config;
