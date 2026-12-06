# ScentAI

AI-powered perfume e-commerce storefront. This repository currently contains the
**Tasks 1 to 4** from the implementation plan: project scaffolding, database
schema, authentication, the browsable product catalog, and the cart, mock checkout, orders
and verified-buyer reviews, and the admin panel. The catalog stays browsable **without PostgreSQL** thanks
to a built-in sample-data fallback; checkout, orders and reviews need the database. The AI features (descriptions,
sentiment, dynamic pricing, RAG chatbot) arrive in later tasks.

## Quick start

```bash
npm install        # if you haven't already
npm run dev        # start the dev server
```

Open <http://localhost:3000>.

You can browse the catalog, filter by category / price / search, sort, open a
product detail page, add items to the cart (client-side), and sign in / register —
**all without a database**. Login, registration, and `/admin` require PostgreSQL
(see below).

## How it works without PostgreSQL

`lib/products.ts` tries PostgreSQL via Prisma on every query. If the database is
unreachable it catches the error and serves the in-memory sample catalog from
`lib/data/catalog.ts` instead. The moment you start Postgres and run a migration +
seed, the **same code paths return real data** — no code changes needed. This is
the "graceful degradation" principle from the architecture plan.

Logs will show `Prisma unavailable — serving sample data` while Postgres is down;
that is expected.

## Database setup (PostgreSQL)

Set `DATABASE_URL` in `.env` (see `.env.example`), then:

```bash
npx prisma migrate dev --name init   # creates the database if missing, applies migrations
npm run db:seed                      # 5 categories, 24 products, 88 perfume reviews, 12 store reviews, admin user (safe to re-run)
npm run dev
```

This has been done on the development machine: the `scentai` database exists, the `init`
migration is applied (`prisma/migrations/`) and the seed has run. `.env` is gitignored.

Sign in as the seeded admin:

- Email: `admin@scentai.test`
- Password: `admin12345`

(configurable via `ADMIN_SEED_EMAIL` / `ADMIN_SEED_PASSWORD` in `.env`). `/admin`
is protected by the proxy (Next 16's renamed middleware) and only the `ADMIN` role
can access it.

## Cart, checkout, orders and reviews (Task 3)
- **Cart** (`/cart`): change quantities (capped by stock and at 20 per line), remove items, see the
  subtotal. The cart stays in localStorage; the header bag icon links here.
- **Checkout** (`/checkout`, sign-in required; guests are sent to `/login` and come back). The
  browser sends only product ids, quantities and the shipping address to `POST /api/orders`.
  The server reads prices from the database and, in one transaction, decrements stock with a
  conditional update (no overselling when two people buy the last bottle) and creates the
  `Order` + `OrderItem` rows with price snapshots. No payment is taken: orders are saved as `PAID`.
- **Orders**: `/orders` (history) and `/orders/[id]` (detail, only your own orders).
- **Reviews**: on a product page, a signed-in customer who has a `PAID`, `SHIPPED` or `DELIVERED`
  order containing that product can submit a rating (1 to 5), a title and a text to
  `POST /api/products/[slug]/reviews`. The author comes from the session. A unique index
  (`@@unique([productId, authorId])`) allows one review per user per product, and
  `Product.rating` is recalculated in the same transaction. Others see why the form is hidden.
- **Store reviews** (customer satisfaction and service): `/reviews` lists every review of the
  shop itself (delivery, packaging, support) with the average rating. A signed-in customer with at
  least one purchased order can post one store review (`POST /api/store-reviews`, one per user via
  a unique `StoreReview.authorId`). The footer on every storefront page shows the average and the
  3 newest store reviews. Twelve sample reviews are seeded from `lib/data/store-reviews.ts`, which is
  also the fallback when the database is down.
- Migration: `prisma/migrations/20261130170000_orders_and_reviews` (shipping columns on `Order`,
  unique index on `Review`) and `20261201090000_store_reviews` (`StoreReview` table). Run `npx prisma migrate deploy` (or `npm run db:migrate`) after pulling.

## Sample reviews (college project data)
Every perfume has 3 to 4 written reviews (the catalog's own plus two per perfume from
`lib/data/extra-reviews.ts`) and the shop has 12 service reviews. They are invented sample data for
this college project. `npm run db:seed` upserts them by fixed id, so re-running it adds new ones
without duplicating old ones. `Product.rating` keeps the value written in the catalog.

## Security: rate limits and safe redirects
- **Rate limits** (`lib/rate-limit.ts`, in-memory, per server process). Over the limit the API
  answers `429` with a `Retry-After` header; the forms show the message.

  | What | Limit |
  | --- | --- |
  | Failed sign-ins per email | 5 per 15 min (then even the right password is refused until the window ends) |
  | Failed sign-ins per client IP | 20 per 15 min |
  | Registrations per client IP | 5 per hour |
  | Checkouts per user | 10 per 10 min |
  | Reviews per user (perfume + store together) | 10 per hour |

  Counters reset when the server restarts. With several servers you would move them to Redis.
  IP-based limits trust `x-forwarded-for`, which only a proxy in front of the app can make reliable.
- **Safe sign-in redirect** (`lib/safe-redirect.ts`): `/login?callbackUrl=...` only sends you to a
  page on this site; anything else (another domain, `//host`, `javascript:`) goes to `/`.

## Admin panel (Task 4)
Sign in as the admin and open `/admin`. The screens are functional; their visual design comes later.

| Screen | What it does |
| --- | --- |
| Dashboard `/admin` | Revenue (PAID, SHIPPED, DELIVERED orders), order count, orders by status, low stock (5 or fewer), latest 5 orders, customer and review counts |
| Products `/admin/products` | Search; quick stock edit per row; create and edit forms (prices typed in dollars, stored as cents); image URLs must be https from `picsum.photos` / `fastly.picsum.photos` (the hosts `next/image` allows); delete only perfumes that were never ordered (otherwise set stock to 0) |
| Orders `/admin/orders` | Filter by status; detail page with the allowed next steps: PENDING to PAID, PAID to SHIPPED, SHIPPED to DELIVERED, PENDING or PAID to CANCELLED. Delivered and cancelled orders are final. Cancelling puts the stock back |
| Reviews `/admin/reviews` | Perfume and store reviews in two tabs; delete. Deleting a perfume review recalculates its rating from the remaining reviews |
| Featured `/admin/featured` | Add a perfume to the hero carousel, change tag and colours, move up or down, remove |
| Lists `/admin/lists` | The editable dropdown lists: categories, genders and carousel tags. Rename, add, and delete options that nothing uses |

**Editable dropdowns.** The Category, Gender and Tag dropdowns have a **+** button that adds a new
option on the spot (it is saved and selected). New options get a key generated from the name
(`summer-picks`, or `SUMMER_PICKS` for tags) that never changes; renaming changes only the label.
Categories, genders (`Gender` table) and tags (`FeaturedTag` table) are linked to products and
carousel rows by foreign keys, so an option in use cannot be deleted. New categories get their own
store page with the neutral colour theme (custom colours come with the design work). Order
statuses stay fixed, because each step has its own rules.

Security: the proxy protects the `/admin` pages and the admin layout checks the session again.
Every `/api/admin/*` route calls `requireAdmin()` (`lib/admin/guard.ts`), which answers 401 for
guests and 403 for non-admins, reads the role **from the database** (so a demoted admin loses access
at once, even with an old session token), and rate-limits admin writes (300 per 10 minutes).
Bodies are validated with zod. Status changes use compare-and-set, so two admins cancelling the
same order at once restock it only once.

## Featured perfumes (home page hero)

Which perfumes appear in the hero carousel, their order, their "New Launch" / "Best Seller" tag
and their three bottle colours are stored in the `FeaturedProduct` table, so an admin can change
them without touching code: use **Admin, Featured** (`/admin/featured`). `lib/data/featured.ts` only provides the first seed values and the
fallback used when the database is unreachable. If the table is empty the hero is hidden.

## Tech stack & notable choices

- **Next.js 16** (App Router, Turbopack) + **React 19** + **TypeScript**
- **Tailwind CSS v4** (CSS-based config, no `tailwind.config.js`)
- **shadcn/ui** ("base-nova" style, built on **Base UI** — not Radix)
- **Prisma 6** + PostgreSQL — classic `datasource` model (matches the plan and
  standard docs/tutorials; Prisma 7 moved to an adapter-config model we avoided)
- **Auth.js v5** (`next-auth@beta`) with a Credentials provider, JWT sessions,
  and an edge-safe config split (`auth.config.ts` for the proxy, `auth.ts` for the
  DB-backed authorize)
- **Zustand** for client cart state (persisted to localStorage)
- **lucide-react** icons, **sonner** toasts

Two Next 16 decisions worth knowing:

1. **`middleware.ts` → `proxy.ts`**: Next 16 renamed the middleware file convention.
   Auth is wired through `proxy.ts` (see `auth.config.ts`).
2. **`cacheComponents` / `partialPrefetching` disabled** in `next.config.ts`. The
   storefront is fully dynamic (per-user auth + per-query filtering), and these
   PPR features conflicted with libraries using non-deterministic values during
   SSR. Classic dynamic rendering fits the project and matches tutorials.

## Project structure

```
app/
  (storefront)/            route group: public storefront (header/footer layout)
    layout.tsx
    page.tsx               catalog: hero, search, filters, sort, product grid
    products/[slug]/page.tsx   detail: gallery, notes, add-to-cart, reviews + review form, related
    cart/page.tsx              cart page
    checkout/page.tsx          mock checkout (sign-in required)
    orders/page.tsx  orders/[id]/page.tsx   order history and detail
    reviews/page.tsx           store (service) reviews + form
    login/page.tsx  register/page.tsx
  admin/                   admin panel: layout, dashboard, products (list/new/[id]),
                           orders (list/[id]), reviews, featured, lists
  api/
    auth/[...nextauth]/route.ts  Auth.js handlers
    auth/register/route.ts       create account (writes to DB)
    products/route.ts           GET /api/products (list + filters)
    products/[slug]/route.ts    GET /api/products/[slug]
    products/[slug]/reviews/route.ts   POST a review (verified buyers only)
    orders/route.ts             POST /api/orders (mock checkout)
    admin/...                   admin API: products, orders/[id], reviews/[id],
                                store-reviews/[id], featured (+ [id]),
                                options/[list] (+ [key]); all admin-only
    store-reviews/route.ts      POST a store review (customers with an order)
  layout.tsx               root: fonts (Geist + Playfair Display), Toaster
  globals.css              Tailwind v4 theme tokens
auth.config.ts             edge-safe Auth.js config (used by proxy)
auth.ts                    full config + Credentials provider (Node runtime)
proxy.ts                   protects /admin
lib/
  data/catalog.ts          sample catalog (24 products, 5 categories) — single
                           source of truth for fallback + seed
  products.ts              data layer: Prisma with sample-data fallback
  prisma.ts                PrismaClient singleton
  password.ts              bcrypt helpers
  rate-limit.ts            in-memory rate limiter + 429 helper
  safe-redirect.ts         same-site check for callbackUrl
  cart-store.ts            Zustand cart store (+ useCartHydrated)
  orders.ts                checkout transaction, order queries
  admin/                   guard (requireAdmin), products, orders (status rules),
                           reviews, featured, options (editable lists), stats, errors
  reviews.ts               review eligibility + create (recalculates rating)
  store-reviews.ts         store reviews: list, summary, eligibility, create
  data/store-reviews.ts    sample store reviews (seed + fallback)
  format.ts                price/date formatting
prisma/
  schema.prisma            User, Category, Gender, Product, ProductImage, Review,
                           StoreReview, Order, OrderItem, FeaturedProduct, FeaturedTag
  seed.ts                  seeds catalog + admin user (run after migrate)
```

## Separate test database
Tests never use the development database from `.env`. Vitest and Playwright read `.env.test`
(gitignored; template `.env.test.example`), which points at **`scentai_test`**:

| Environment | Database | `DATABASE_URL` comes from |
| --- | --- | --- |
| Development (`npm run dev`) | `scentai` | `.env` |
| Tests (`npm test`, `npm run test:e2e`) | `scentai_test` | `.env.test` (overrides `.env`) |
| Production (not deployed yet) | a hosted PostgreSQL | the host's environment settings, never a file in git |

- Before every run the test database is migrated and seeded automatically (`prisma migrate deploy`
  + the idempotent seed). It is created on first use.
- **Safety guard** (`scripts/test-db.mts`): tests refuse to start unless the database name ends in
  `_test` and differs from the one in `.env`. It is checked in the Vitest and Playwright configs and
  again in every Vitest worker.
- `npm run test:db:reset` drops and rebuilds the test database (clean slate). `npm run test:db:prepare`
  only applies migrations and the seed.
- Playwright always starts its own server on port 3100 with the test `DATABASE_URL`, and does not
  reuse an existing one (it might be connected to another database).
- Production later: set `DATABASE_URL` and `AUTH_SECRET` on the host, deploy migrations with
  `npx prisma migrate deploy` (never `migrate dev` or `migrate reset` there), and do not seed the
  sample reviews.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` / `start` | Production build / serve |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest: 102 tests (API filters, auth logic, schema, featured perfumes, card snapshot, orders, reviews, store reviews, rate limits, safe redirects, admin API, editable lists). Files run one at a time. Uses the `scentai_test` database. |
| `npm run test:e2e` | Playwright: 50 browser tests (carousel unlock, filters, cart, checkout, reviews, store reviews, sign-in/out, redirect and lockout, admin panel, editable dropdowns). Prepares the test database, builds and starts the app on port 3100. |
| `npm run test:db:prepare` | Migrate + seed the test database (also runs before tests) |
| `npm run test:db:reset` | Drop and rebuild the test database |
| `npm run db:migrate` | `prisma migrate dev` (needs Postgres) |
| `npm run db:seed` | `prisma db seed` (needs Postgres) |
| `npm run db:studio` | Prisma Studio (needs Postgres) |

## What's done vs. pending

**Done (Task 1 & 2, non-PostgreSQL parts):** Next.js + Tailwind + shadcn scaffold;
Prisma schema; Auth.js (login/register UI, credentials provider, admin gate via
proxy); folder structure; env files; sample catalog data; data layer with fallback;
product API routes; catalog grid (search/category/price/sort); product detail
(gallery, notes, reviews, related); cart store + add-to-cart; admin gate.

**Verified against PostgreSQL:** migration, seed, live product queries, registration, login,
the admin gate, checkout, orders, reviews, store reviews, rate limits, the admin panel, 102 Vitest tests and 50 Playwright browser tests. Input is validated with zod (`lib/validation.ts`).

**Known gaps:** see Appendix B of `ScentAI_Interview_QA.pdf` (browser tests cover Chromium desktop only,
rate limits are in-memory per process).

**Done (Task 3):** cart page, mock checkout with server-side pricing and stock checks, order
history/detail, verified-buyer reviews (one per user per product), store (service) reviews
with a footer strip and a `/reviews` page.

**Done (Task 4):** admin panel with dashboard, product CRUD and stock, order status changes
(cancel restocks), review moderation and the featured carousel editor.

**Done (Task 9):** RAG support chatbot. The Python service (`ai-service/rag/`) indexes products, FAQs and
policies in ChromaDB (OpenAI `text-embedding-3-small`), retrieves the top 5 chunks, reranks to 3 and has
`gpt-4o-mini` answer with source citations. Help content lives in `lib/data/support-content.ts` (also shown
at `/help`). The widget is `components/chatbot-widget.tsx`, talking to `POST /api/chatbot`. The index builds
itself on the first question; rebuild it after catalog changes with `POST /api/admin/chatbot/reindex`
(admin) or `POST /ai/chatbot/reindex`. Signed-in customers can ask about their own orders and let the
assistant propose "add to cart", "order" or "cancel order"; each proposal is a button the customer must press,
and the buttons use `POST /api/orders` and `POST /api/orders/[id]/cancel` (own orders only). Start with `pip install -r requirements.txt` in `ai-service`.
**Upcoming tasks:** Tasks 5–9 (Python AI service, descriptions, sentiment, dynamic pricing, RAG
chatbot), Task 10 (integration, polish, report).

## Notes

- Product images use [Picsum Photos](https://picsum.photos) placeholders (see
  `lib/data/catalog.ts`) — replace with real imagery later. Images require an
  internet connection to load.
- `.env` is gitignored; `.env.example` is committed as the setup template.
- Checkout is a demo: no payment provider is connected.
