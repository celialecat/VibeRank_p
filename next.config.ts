import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * Infrastructure SDKs must stay outside the bundle: dockerode pulls native
   * `.node` addons through ssh2, and Prisma / simple-git resolve files at runtime.
   */
  serverExternalPackages: [
    "@prisma/client",
    "@prisma/adapter-pg",
    "dockerode",
    "e2b",
    "simple-git",
  ],
};

export default nextConfig;
