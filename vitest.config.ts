import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Pure-function tests still import the Prisma singleton transitively; a dummy
    // URL is enough since no query is ever issued.
    env: { DATABASE_URL: "postgresql://vitest:vitest@127.0.0.1:5432/vitest" },
  },
});
