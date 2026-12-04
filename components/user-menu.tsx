"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";
import { Button, buttonVariants } from "@/components/ui/button";
import { LogOutIcon, PackageIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function UserMenu({
  user,
}: {
  user: { name?: string | null; email?: string | null; role?: string };
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="hidden text-sm text-muted-foreground sm:inline">
        {user.name ?? user.email}
        {user.role === "ADMIN" ? " · Admin" : ""}
      </span>
      <Link href="/orders" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>
        <PackageIcon />
        <span className="hidden sm:inline">Orders</span>
      </Link>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => signOut({ redirectTo: "/" })}
      >
        <LogOutIcon />
        <span className="hidden sm:inline">Sign out</span>
      </Button>
    </div>
  );
}
