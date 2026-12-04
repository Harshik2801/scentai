import { useId } from "react";

/**
 * Hand-drawn SVG perfume bottle. `pressKey` changes every time the bottle is
 * pressed, which restarts the cap "press" animation.
 * The sprayer nozzle sits at roughly 32% / 6% of the bottle box (used by the
 * hero to place the mist).
 */
export function PerfumeBottle({
  name,
  brand,
  from,
  to,
  pressKey = 0,
  className,
}: {
  name: string;
  brand: string;
  from: string;
  to: string;
  pressKey?: number;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const words = name.split(" ");
  const mid = Math.ceil(words.length / 2);
  const lines = [words.slice(0, mid).join(" "), words.slice(mid).join(" ")].filter(Boolean);

  return (
    <svg
      viewBox="0 0 200 320"
      className={className}
      role="img"
      aria-label={`${name} perfume bottle`}
    >
      <defs>
        <linearGradient id={`liq${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
        <linearGradient id={`gold${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset="0.5" stopColor="#d4a017" />
          <stop offset="1" stopColor="#92620a" />
        </linearGradient>
        <linearGradient id={`glass${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.06" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.2" />
        </linearGradient>
      </defs>

      {/* ground shadow */}
      <ellipse cx="100" cy="312" rx="62" ry="6" fill="#000" opacity="0.35" />

      {/* glass body */}
      <rect x="30" y="74" width="140" height="232" rx="26" fill={`url(#glass${uid})`} stroke="#fff" strokeOpacity="0.4" strokeWidth="2" />
      {/* liquid */}
      <rect x="37" y="122" width="126" height="177" rx="21" fill={`url(#liq${uid})`} opacity="0.92" />
      <path d="M37 122 Q68 112 100 122 T163 122" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="2" />
      {/* highlight */}
      <rect x="44" y="92" width="9" height="196" rx="4.5" fill="#fff" opacity="0.28" />

      {/* label */}
      <rect x="58" y="168" width="84" height="78" rx="5" fill="#fffdf7" opacity="0.94" />
      <rect x="62" y="172" width="76" height="70" rx="3" fill="none" stroke="#b8860b" strokeOpacity="0.6" strokeWidth="0.8" />
      <text x="100" y="188" textAnchor="middle" fontSize="7" letterSpacing="1.5" fill="#6b5a2e" fontFamily="sans-serif">
        {brand.toUpperCase().slice(0, 16)}
      </text>
      {lines.map((l, i) => (
        <text
          key={i}
          x="100"
          y={reflowY(i, lines.length)}
          textAnchor="middle"
          fontSize="14"
          fontWeight="700"
          fill="#1c1917"
          fontFamily="Georgia, 'Times New Roman', serif"
        >
          {l}
        </text>
      ))}

      {/* neck + collar */}
      <rect x="88" y="42" width="24" height="24" fill="#cbd5e1" />
      <rect x="76" y="62" width="48" height="14" rx="3" fill={`url(#gold${uid})`} />

      {/* pressable cap + sprayer arm */}
      <g key={pressKey} className={pressKey > 0 ? "bottle-cap-press" : undefined}>
        <rect x="78" y="8" width="44" height="36" rx="7" fill={`url(#gold${uid})`} />
        <rect x="60" y="14" width="26" height="9" rx="3" fill={`url(#gold${uid})`} />
        <rect x="84" y="12" width="4" height="26" rx="2" fill="#fff" opacity="0.35" />
      </g>
    </svg>
  );
}

function reflowY(i: number, total: number) {
  return total === 1 ? 214 : 208 + i * 18;
}
