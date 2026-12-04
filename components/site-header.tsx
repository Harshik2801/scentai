import Link from "next/link";
import { auth } from "@/auth";
import { CartIndicator } from "@/components/cart-indicator";
import { UserMenu } from "@/components/user-menu";
import { buttonVariants } from "@/components/ui/button";
import { getCategories } from "@/lib/products";
import { cn } from "@/lib/utils";

export async function SiteHeader() {
  const session = await auth();
  const categories = await getCategories();

  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <Link
          href="/"
          className="text-gradient font-heading text-2xl font-semibold tracking-tight"
        >
          ScentAI
        </Link>

        <nav className="hidden gap-6 md:flex">
          <Link
            href="/category/all"
            className="text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            Browse all
          </Link>
          {categories.slice(0, 4).map((c) => (
            <Link
              key={c.slug}
              href={`/category/${c.slug}`}
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              {c.name}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1.5">
          <CartIndicator />
          {session?.user ? (
            <UserMenu user={session.user} />
          ) : (
            <>
              <Link
                href="/login"
                className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
              >
                Sign in
              </Link>
              <Link href="/register" className={cn(buttonVariants({ size: "sm" }))}>
                Register
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
