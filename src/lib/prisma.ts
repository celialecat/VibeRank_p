import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { serverEnv } from "@/lib/env";

type Client = PrismaClient<"warn" | "error">;

function createPrismaClient(): Client {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: serverEnv().DATABASE_URL }),
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

const globalForPrisma = globalThis as unknown as { prisma?: Client };

function client(): Client {
  const existing = globalForPrisma.prisma;
  if (existing) return existing;
  const created = createPrismaClient();
  globalForPrisma.prisma = created;
  return created;
}

/**
 * Connection is opened on first query, not on import: `next build` collects page
 * data by importing every route module, and a build machine has no DATABASE_URL.
 */
export const prisma = new Proxy({} as Client, {
  get(_target, property) {
    const instance = client();
    const value: unknown = Reflect.get(instance, property);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
