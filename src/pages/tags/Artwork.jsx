import { useId } from "react";
// Dvojice papírových visaček v barvě vybraného štítku.
export function Artwork() {
  const id = useId();
  const cut =
    "M5 38 Q5 33 10 29 L44 4 Q49 1 54 1 H140 Q151 1 151 12 V79 Q151 90 140 90 H54 Q48 90 43 86 L10 61 Q5 57 5 52 Z M34 45 a7 7 0 1 0 .01 0";
  return (
    <svg className="art" viewBox="0 0 265 190" aria-hidden="true" fill="none">
      <defs>
        <linearGradient id={id + "ink"} x1="0" x2=".8" y1="0" y2="1">
          <stop stopColor="white" stopOpacity=".4" />
          <stop offset=".54" stopColor="white" stopOpacity=".03" />
          <stop offset="1" stopColor="#0d0836" stopOpacity=".24" />
        </linearGradient>
        <linearGradient id={id + "paper"} x2=".7" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity=".45" />
        </linearGradient>
        <clipPath id={id + "clip"}>
          <path d={cut} clipRule="evenodd" />
        </clipPath>
      </defs>
      <g transform="translate(63 45) rotate(-23 53 45)" className="shadow">
        <path d={cut} fillRule="evenodd" fill="var(--pastel)" />
        <path
          d={cut}
          fillRule="evenodd"
          fill={"url(#" + id + "paper)"}
          stroke="#fff"
          strokeWidth="1.5"
        />
      </g>
      <g transform="translate(70 47) rotate(17 34 45)" className="shadow">
        <path d={cut} fillRule="evenodd" fill="var(--tone)" />
        <path
          d={cut}
          fillRule="evenodd"
          fill={"url(#" + id + "ink)"}
          stroke="white"
          strokeOpacity=".4"
        />
        <g clipPath={"url(#" + id + "clip)"}>
          {Array.from({ length: 26 }, (_, i) => (
            <ellipse
              key={i}
              cx="160"
              cy="73"
              rx={23 + i * 3.1}
              ry={23 + i * 4}
              stroke="var(--artline)"
              strokeWidth=".75"
              opacity=".46"
            />
          ))}
        </g>
        <circle
          cx="34"
          cy="52"
          r="10"
          stroke="white"
          strokeWidth="4"
          opacity=".9"
        />
      </g>
      <path
        d="M108 100C92 98 90 90 84 78C63 33 30 55 38 76C45 96 81 90 89 71C102 42 82 20 61 24C31 29 32 77 70 93Q84 99 97 99"
        stroke="var(--string)"
        strokeLinecap="round"
        strokeWidth="2.7"
      />
    </svg>
  );
}
