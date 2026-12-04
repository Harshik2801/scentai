import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { auth } from "@/auth";
import { AdminNav } from "@/components/admin/admin-nav";
import { UserMenu } from "@/components/user-menu";

export const metadata = { title: { default: "Admin", template: "%s | ScentAI Admin" } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Defense in depth: the proxy already gates /admin, but verify the session here too so
  // server-rendered admin content is never served to non-admins. Every /api/admin route
  // checks again (lib/admin/guard.ts), because the proxy does not cover the API.
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") redirect("/login?callbackUrl=/admin");

  return (
    <div className="min-h-dvh">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="font-heading text-lg font-semibold">
              ScentAI Admin
            </Link>
            <Link
              href="/"
              className="hidden items-center gap-1 text-sm text-muted-foreground hover:text-foreground sm:inline-flex"
            >
              <ArrowLeftIcon className="size-3.5" />
              Back to store
            </Link>
          </div>
          <UserMenu user={session.user} />
        </div>
      </header>
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 md:flex-row">
        <aside className="md:w-48 md:shrink-0">
          <AdminNav />
        </aside>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
