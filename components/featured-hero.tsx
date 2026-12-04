"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  LockIcon,
  PointerIcon,
  ShoppingBagIcon,
  SparklesIcon,
} from "lucide-react";
import { toast } from "sonner";
import { PerfumeBottle } from "@/components/perfume-bottle";
import { StarRating } from "@/components/star-rating";
import { useCart } from "@/lib/cart-store";
import { formatPrice } from "@/lib/format";

export type FeaturedItem = {
  tag: string;
  from: string;
  to: string;
  glow: string;
  product: {
    id: string;
    slug: string;
    name: string;
    brand: string;
    description: string;
    notes: string[];
    sizeMl: number;
    priceCents: number;
    stock: number;
    gender: string;
    rating: number;
    reviewCount: number;
    images: { url: string }[];
  };
};

// Mist particles that burst out of the sprayer nozzle (dx/dy in px).
const MIST = [
  { dx: -70, dy: -26, d: 0 },
  { dx: -110, dy: -4, d: 40 },
  { dx: -90, dy: 30, d: 80 },
  { dx: -140, dy: -18, d: 120 },
  { dx: -125, dy: 40, d: 60 },
  { dx: -60, dy: 12, d: 20 },
  { dx: -160, dy: 10, d: 150 },
  { dx: -100, dy: -40, d: 100 },
];

const AUTO_MS = 4500; // time between automatic rotations
const IDLE_TICKS = 2; // skip this many rotations (about 9s) after the user interacts

export function FeaturedHero({ items }: { items: FeaturedItem[] }) {
  const n = items.length;
  const [index, setIndex] = useState(0);
  // Each bottle is unlocked individually, only after it has been clicked.
  const [unlocked, setUnlocked] = useState<string[]>([]);
  const [sprayKeys, setSprayKeys] = useState<Record<string, number>>({});
  const hovering = useRef(false);
  const skipTicks = useRef(0);
  const addItem = useCart((s) => s.addItem);

  const current = items[index];
  const p = current.product;
  const isUnlocked = unlocked.includes(p.id);

  // Auto-rotate the carousel unless the visitor is hovering or recently interacted.
  useEffect(() => {
    if (n < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => {
      if (hovering.current) return;
      if (skipTicks.current > 0) {
        skipTicks.current -= 1;
        return;
      }
      setIndex((i) => (i + 1) % n);
    }, AUTO_MS);
    return () => clearInterval(t);
  }, [n]);

  function touch() {
    skipTicks.current = IDLE_TICKS;
  }

  /** Clicking a bottle brings it to the front, sprays it and unlocks only that bottle. */
  function press(i: number) {
    touch();
    const id = items[i].product.id;
    setIndex(i);
    setUnlocked((u) => (u.includes(id) ? u : [...u, id]));
    setSprayKeys((k) => ({ ...k, [id]: (k[id] ?? 0) + 1 }));
  }

  function go(delta: number) {
    touch();
    setIndex((i) => (i + delta + n) % n);
  }

  /** Signed distance from the front position, wrapped to the shortest direction. */
  function offsetOf(i: number) {
    let d = (i - index + n) % n;
    if (d > n / 2) d -= n;
    return d;
  }

  return (
    <section
      onMouseEnter={() => (hovering.current = true)}
      onMouseLeave={() => (hovering.current = false)}
      className="relative isolate overflow-hidden rounded-3xl bg-[linear-gradient(135deg,#1a0b24_0%,#0b0b10_50%,#1f1008_100%)] text-white shadow-2xl shadow-black/50 ring-1 ring-white/10"
      style={{ minHeight: "min(640px, 78vh)" }}
    >
      {/* colour glow that follows the front perfume */}
      <div
        className="pointer-events-none absolute -left-24 top-1/2 -z-10 size-[540px] -translate-y-1/2 rounded-full opacity-45 blur-[110px] transition-colors duration-1000"
        style={{ backgroundColor: current.glow }}
      />
      <div
        className="pointer-events-none absolute -right-32 -top-24 -z-10 size-[400px] rounded-full opacity-25 blur-[100px] transition-colors duration-1000"
        style={{ backgroundColor: current.to }}
      />
      {[
        "left-[8%] top-[18%]",
        "left-[42%] top-[10%]",
        "left-[30%] top-[82%]",
        "left-[48%] top-[60%]",
        "left-[14%] top-[62%]",
      ].map((pos, i) => (
        <span
          key={i}
          className={`sparkle absolute ${pos} -z-10 size-1.5 rounded-full bg-white/70`}
          style={{ animationDelay: `${i * 0.7}s` }}
        />
      ))}

      <div className="grid items-center gap-6 p-6 sm:p-8 lg:grid-cols-2 lg:p-12">
        {/* ---------------- Carousel stage ---------------- */}
        <div className="flex flex-col items-center">
          <span
            key={`tag-${index}`}
            className="animate-rise mb-3 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium tracking-wide backdrop-blur"
          >
            <SparklesIcon className="size-3.5" style={{ color: current.glow }} />
            {current.tag}
          </span>

          <div
            className="relative h-[330px] w-full overflow-hidden sm:h-[380px]"
            role="group"
            aria-roledescription="carousel"
            aria-label="Featured perfumes"
          >
            {items.map((it, i) => {
              const off = offsetOf(i);
              const abs = Math.abs(off);
              const id = it.product.id;
              const front = off === 0;
              const locked = !unlocked.includes(id);
              const sprays = sprayKeys[id] ?? 0;
              return (
                <div
                  key={id}
                  className="absolute left-1/2 top-2 w-[160px] transition-all duration-700 ease-[cubic-bezier(0.22,0.8,0.25,1)] sm:w-[190px]"
                  style={{
                    transform: `translateX(calc(-50% + ${off * 105}%)) scale(${
                      front ? 1 : abs === 1 ? 0.6 : 0.4
                    })`,
                    opacity: front ? 1 : abs === 1 ? 0.5 : 0,
                    filter: front ? "none" : `blur(${abs * 1.5}px) saturate(0.7)`,
                    zIndex: 10 - abs,
                    pointerEvents: abs > 1 ? "none" : "auto",
                  }}
                >
                  {front && locked && (
                    <>
                      <span className="pulse-ring pointer-events-none absolute inset-[-10%] rounded-full border-2 border-white/50" />
                      <span
                        className="pulse-ring pointer-events-none absolute inset-[-10%] rounded-full border-2 border-white/50"
                        style={{ animationDelay: "0.9s" }}
                      />
                    </>
                  )}

                  {sprays > 0 && (
                    <div
                      key={sprays}
                      className="pointer-events-none absolute left-[32%] top-[6%] z-20"
                    >
                      {MIST.map((m, k) => (
                        <span
                          key={k}
                          className="mist absolute size-4 rounded-full bg-white/70 blur-[3px]"
                          style={
                            {
                              "--dx": `${m.dx}px`,
                              "--dy": `${m.dy}px`,
                              animationDelay: `${m.d}ms`,
                            } as React.CSSProperties
                          }
                        />
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => press(i)}
                    tabIndex={abs > 1 ? -1 : 0}
                    aria-label={
                      locked
                        ? `Press the ${it.product.name} bottle to unlock its price and details`
                        : `Spray ${it.product.name}`
                    }
                    className={`${front ? "bottle-float" : ""} relative block w-full cursor-pointer transition-transform duration-300 hover:scale-105 active:scale-95`}
                  >
                    <PerfumeBottle
                      name={it.product.name}
                      brand={it.product.brand}
                      from={it.from}
                      to={it.to}
                      pressKey={sprays}
                      className="drop-shadow-[0_20px_40px_rgba(0,0,0,0.55)]"
                    />
                    {locked && !front && (
                      <span className="absolute left-1/2 top-[55%] flex size-9 -translate-x-1/2 items-center justify-center rounded-full bg-black/60 backdrop-blur">
                        <LockIcon className="size-4" />
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {/* press hint */}
          <div
            className={`mt-1 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-all duration-500 ${
              isUnlocked
                ? "bg-white/10 text-white/70"
                : "tap-hint bg-white text-black shadow-[0_0_30px_rgba(255,255,255,0.35)]"
            }`}
          >
            <PointerIcon className="size-4" />
            {isUnlocked ? "Press again for another spritz" : "Press the bottle to unlock"}
          </div>

          {/* arrows + dots */}
          <div className="mt-5 flex items-center gap-4">
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="Previous perfume"
              className="inline-flex size-9 items-center justify-center rounded-full border border-white/20 transition hover:bg-white/10"
            >
              <ChevronLeftIcon className="size-4" />
            </button>
            <div className="flex items-center gap-2">
              {items.map((it, i) => (
                <button
                  key={it.product.id}
                  type="button"
                  onClick={() => {
                    touch();
                    setIndex(i);
                  }}
                  aria-label={`Show ${it.product.name}`}
                  aria-current={i === index}
                  className={`h-2 rounded-full transition-all duration-300 ${
                    i === index ? "w-7" : "w-2 bg-white/30 hover:bg-white/60"
                  }`}
                  style={i === index ? { backgroundColor: it.glow } : undefined}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="Next perfume"
              className="inline-flex size-9 items-center justify-center rounded-full border border-white/20 transition hover:bg-white/10"
            >
              <ChevronRightIcon className="size-4" />
            </button>
          </div>
        </div>

        {/* ---------------- Main product section ---------------- */}
        <div key={`panel-${index}`} className="animate-rise">
          <p className="text-sm uppercase tracking-[0.25em] text-white/50">{p.brand}</p>
          <h1 className="mt-2 font-heading text-4xl font-semibold leading-tight sm:text-5xl">
            {p.name}
          </h1>

          <div className="relative mt-6">
            <div
              inert={!isUnlocked}
              aria-hidden={!isUnlocked}
              className={`space-y-5 transition-all duration-700 ${
                isUnlocked ? "blur-0 select-text" : "pointer-events-none select-none blur-md"
              }`}
            >
              <div className="flex flex-wrap items-center gap-4">
                <span
                  className="font-heading text-4xl font-semibold"
                  style={{ color: current.glow }}
                >
                  {formatPrice(p.priceCents)}
                </span>
                <div className="flex items-center gap-2">
                  <StarRating rating={p.rating} showValue />
                  <span className="text-sm text-white/50">({p.reviewCount})</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-full border border-white/20 px-2.5 py-1">
                  {p.sizeMl} ml
                </span>
                <span className="rounded-full border border-white/20 px-2.5 py-1 capitalize">
                  {p.gender}
                </span>
                <span className="rounded-full border border-white/20 px-2.5 py-1">
                  {p.stock > 0 ? (p.stock < 10 ? `Only ${p.stock} left` : "In stock") : "Sold out"}
                </span>
              </div>

              <p className="max-w-md text-white/70">{p.description}</p>

              <div>
                <p className="mb-2 text-xs uppercase tracking-widest text-white/40">Notes</p>
                <div className="flex flex-wrap gap-2">
                  {p.notes.map((note, i) => (
                    <span
                      key={note}
                      className={`${isUnlocked ? "animate-rise" : ""} rounded-full px-3 py-1 text-sm text-black`}
                      style={{
                        backgroundColor: current.from,
                        animationDelay: `${150 + i * 90}ms`,
                      }}
                    >
                      {note}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  disabled={p.stock <= 0}
                  onClick={() => {
                    addItem({
                      productId: p.id,
                      slug: p.slug,
                      name: p.name,
                      priceCents: p.priceCents,
                      image: p.images[0]?.url ?? "",
                      maxQuantity: p.stock,
                    });
                    toast.success(`${p.name} added to your cart`);
                  }}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-sm font-semibold text-black transition hover:scale-105 hover:shadow-[0_0_30px_rgba(255,255,255,0.4)] active:scale-95 disabled:opacity-50"
                >
                  <ShoppingBagIcon className="size-4" />
                  Add to cart
                </button>
                <Link
                  href={`/products/${p.slug}`}
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-white/30 px-6 text-sm font-medium transition hover:bg-white/10"
                >
                  Full details
                  <ArrowRightIcon className="size-4" />
                </Link>
              </div>
            </div>

            {/* Lock overlay. Not clickable on purpose: only pressing the bottle unlocks. */}
            {!isUnlocked && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-center">
                <span className="inline-flex size-12 items-center justify-center rounded-full bg-white/15 backdrop-blur">
                  <LockIcon className="size-5" />
                </span>
                <span className="text-sm font-medium">Price &amp; details are locked</span>
                <span className="text-xs text-white/60">Press the bottle to unlock</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
