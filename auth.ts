import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { authConfig } from "./auth.config";
import { attemptLogin } from "@/lib/credentials";
import { clientIp } from "@/lib/rate-limit";

/**
 * Full Auth.js configuration (Node runtime only). Adds the Credentials
 * provider, which verifies users against PostgreSQL (see lib/credentials.ts).
 * The jwt/session/authorized callbacks live in auth.config.ts so the proxy
 * sees the same session shape (including role).
 *
 * NOTE: do not import this module from client components (it pulls in Prisma).
 * Client-side sign-in / sign-out should use the helpers from "next-auth/react".
 */

/** Reaches the client as `{ error: "CredentialsSignin", code: "rate_limited" }` from signIn(). */
class TooManyAttempts extends CredentialsSignin {
  code = "rate_limited";
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        email: { type: "email" },
        password: { type: "password" },
      },
      async authorize(credentials, request) {
        const c = credentials as { email?: string; password?: string } | undefined;
        const result = await attemptLogin(c?.email, c?.password, clientIp(request.headers));
        if (result.status === "rate-limited") throw new TooManyAttempts();
        return result.status === "ok" ? result.user : null;
      },
    }),
  ],
});
