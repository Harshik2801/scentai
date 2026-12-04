export default function AdminHome() {
  return (
    <div className="space-y-3">
      <h1 className="font-heading text-2xl font-semibold">Admin Dashboard</h1>
      <p className="text-muted-foreground">
        Welcome, admin. Product, order, and review management will be added with
        the admin panel.
      </p>
      <div className="rounded-xl border p-4 text-sm text-muted-foreground">
        This area is protected (admin role required). To use it: start
        PostgreSQL, run{" "}
        <code className="rounded bg-muted px-1 py-0.5">npx prisma migrate dev</code>
        , then{" "}
        <code className="rounded bg-muted px-1 py-0.5">npm run db:seed</code> to
        create the admin user, and sign in as{" "}
        <code className="rounded bg-muted px-1 py-0.5">admin@scentai.test</code>.
      </div>
    </div>
  );
}
