import type { NextAuthConfig } from "next-auth";

/**
 * Edge-safe Auth.js configuration.
 *
 * Imported by middleware (which runs on the edge runtime), so it MUST NOT pull
 * in Prisma, bcryptjs, or any Node-only code. The Credentials provider — which
 * needs the database — is added separately in auth.ts (Node runtime).
 */
export const authConfig = {
  pages: { signIn: "/login" },
  providers: [],
  session: { strategy: "jwt" },
  callbacks: {
    // Copy id/role into the JWT at sign-in, then onto the session. These must live
    // in the edge-safe config too, because proxy.ts builds its session from here.
    jwt({ token, user }) {
      if (user) {
        token.id = user.id as string;
        token.role = (user as { role?: string }).role;
      }
      return token;
    },
    session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as string;
      }
      return session;
    },
    authorized({ auth, request }) {
      // Only /admin routes are protected here (see middleware matcher).
      if (request.nextUrl.pathname.startsWith("/admin")) {
        return auth?.user?.role === "ADMIN";
      }
      return true;
    },
  },
} satisfies NextAuthConfig;
