import { PrismaClient } from "@prisma/client";

/**
 * Single PrismaClient instance per Node process (avoids exhausting DB
 * connections during Next.js hot-reload in dev).
 *
 * This module is only ever imported by server-side code (API routes, server
 * components, server actions). When PostgreSQL is unavailable, callers in
 * lib/products.ts catch the connection error and fall back to sample data.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
