import NextAuth from "next-auth";
import { authConfig } from "./auth.config";

/**
 * Protects /admin routes (Next 16 "proxy" file convention, the renamed
 * middleware). Uses the edge-safe authConfig (no Prisma) so it stays light.
 * The `authorized` callback in authConfig decides access; failing auth
 * redirects to the sign-in page configured there.
 *
 * Note: in Next 16 the proxy runs on the Node.js runtime by default.
 */
const { auth } = NextAuth(authConfig);

export { auth as proxy };

export const config = {
  matcher: ["/admin/:path*"],
};
