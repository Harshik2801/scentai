import { redirect } from "next/navigation";
import { auth } from "@/auth";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Defense in depth — the proxy already gates /admin, but verify the session
  // here too so server-rendered admin content is never served to non-admins.
  const session = await auth();
  if (!session || session.user.role !== "ADMIN") redirect("/login");

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl gap-6 px-4 py-8">
      <aside className="hidden w-48 shrink-0 md:block">
        <div className="font-heading text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Admin
        </div>
        <nav className="mt-2 space-y-1 text-sm">
          <div className="rounded-lg px-3 py-2 text-muted-foreground/70">
            Dashboard
          </div>
          <p className="px-3 py-1.5 text-xs text-muted-foreground/50">
            Products, orders, reviews, pricing &amp; insights arrive with the
            admin panel.
          </p>
        </nav>
      </aside>
      <main className="flex-1">{children}</main>
    </div>
  );
}
