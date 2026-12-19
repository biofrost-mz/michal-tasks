import { memo, useId } from "react";
export const Waves = memo(function Waves() {
  const uid = useId();
  return (
    <svg
      className="silk art"
      viewBox="0 0 560 200"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={uid + "1"} x1="0" x2="1" y1=".4" y2=".6">
          <stop stopColor="var(--gleam)" stopOpacity="0" />
          <stop offset=".44" stopColor="var(--gleam)" stopOpacity=".35" />
          <stop offset=".82" stopColor="var(--wave-tip)" stopOpacity=".92" />
          <stop offset="1" stopColor="var(--gleam)" stopOpacity=".56" />
        </linearGradient>
        <linearGradient id={uid + "2"} x1="0" y1="0" x2=".95" y2=".25">
          <stop stopColor="var(--gleam)" stopOpacity="0" />
          <stop offset=".72" stopColor="var(--gleam)" stopOpacity=".29" />
          <stop offset="1" stopColor="var(--wave-tip)" stopOpacity=".78" />
        </linearGradient>
      </defs>
      {Array.from({ length: 69 }, (_, i) => (
        <path
          key={i}
          d={`M-8 ${155 + i * 1.6} C 182 ${-25 + i * 5.2}, ${253 + i * 2.7} ${410 - i * 6.4}, ${380 + i * 2.9} ${48 - i * 1.2} S 522 24 629 -46`}
          stroke={"url(#" + uid + "1)"}
          strokeWidth=".94"
        />
      ))}
      {Array.from({ length: 46 }, (_, i) => (
        <path
          key={i}
          d={`M96 ${245 + i * 2} C 252 ${194 - i * 6}, ${412 + i * 2} ${-84 + i * 7.2}, 582 ${116 - i * 3.4}`}
          stroke={"url(#" + uid + "2)"}
          strokeWidth="1.1"
        />
      ))}
    </svg>
  );
});
