import { useId } from "react";
export function Silk({ seed = 0 }) {
  const id = useId().replace(/[^a-z0-9]/gi, "");
  return (
    <svg
      viewBox="0 0 466 148"
      className="tm-silk"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id + "s"} x1="0" x2="1" y2=".88">
          <stop stopColor="var(--hero-solid)" />
          <stop offset=".46" stopColor="color-mix(in srgb, var(--accent-deep) 80%, var(--accent-bright))" />
          <stop offset="1" stopColor="color-mix(in srgb, var(--accent-bright) 62%, var(--accent-deep))" />
        </linearGradient>
        <linearGradient id={id + "a"} x1="0" x2=".82" y2=".32">
          <stop stopColor="color-mix(in srgb, var(--accent-bright) 70%, var(--accent-deep))" />
          <stop offset=".62" stopColor="color-mix(in srgb, var(--accent-deep) 62%, var(--accent-bright))" />
          <stop offset="1" stopColor="var(--hero-solid)" />
        </linearGradient>
      </defs>
      <rect width="466" height="148" fill={"url(#" + id + "s)"} />
      <path
        fill={"url(#" + id + "a)"}
        d="M-20 11 Q85 122 210 60 T491 125V165H-20Z"
      />
      <path
        d="M-20 174C120 28 243 223 331 91Q417-40 490 58V170Z"
        fill={"url(#" + id + "s)"}
      />
      <g fill="none" stroke="#fff" strokeWidth=".7" opacity=".42">
        {Array.from({ length: 44 }, (_, k) => (
          <path
            key={k}
            d={`M-12 ${-38 + k * 4} C 130 ${158 - k * 2 + seed * 3} 156 ${-102 + k * 6} 273 ${34 + k * 3} S 459 ${185 - k * 6} 510 ${110 - k * 4}`}
          />
        ))}
      </g>
    </svg>
  );
}
