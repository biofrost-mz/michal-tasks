import { useId } from "react";

const skies = {
  Forest: ["#7cc5ac", "#e1f3b4", "#418f71", "#17604d", "#073e34"],
  Solar: ["#df821c", "#ffe886", "#d78220", "#925018", "#42261c"],
  Ocean: ["#5eb6e2", "#dcfbff", "#52c5e1", "#187fb6", "#074a89"],
  Midnight: ["#151334", "#ac7de5", "#8053bd", "#493081", "#221d49"],
  Paper: ["#f0e2c6", "#fef9eb", "#dec9a8", "#c2a887", "#987552"],
  Peach: ["#fc957f", "#ffe4b2", "#fca28a", "#e87264", "#ae453e"],
  Mono: ["#959fa8", "#e9edf0", "#868e96", "#535b65", "#1d222b"],
};
export default function Landscape({ name }) {
  const id = useId();
  const [sky, haze, far, mid, near] = skies[name];
  const sunX = name === "Solar" ? 74 : 86;
  return (
    <svg
      viewBox="0 0 140 86"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className="ap-scene"
    >
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor={sky} />
          <stop offset=".76" stopColor={haze} />
        </linearGradient>
      </defs>
      <rect width="140" height="86" fill={"url(#" + id + ")"} />
      {name === "Midnight" &&
        Array.from({ length: 29 }, (_, i) => (
          <circle
            key={i}
            cx={(i * 43) % 140}
            cy={(i * 13) % 44}
            r={i % 3 === 0 ? 1 : 0.5}
            fill="white"
          />
        ))}
      {name !== "Paper" && (
        <circle
          cx={sunX}
          cy={name === "Solar" ? 37 : 28}
          r={name === "Solar" ? 22 : 12}
          fill={name === "Solar" ? "#fff799" : "#fffce9"}
        />
      )}
      {name === "Forest" ? (
        <>
          <path fill={far} d="M0 25L27 36L40 34L65 44L101 41L140 26V86H0Z" />
          <path fill={mid} d="M0 39Q27 40 71 60L140 34V86H0Z" />
          {Array.from({ length: 38 }, (_, i) => {
            const h = 12 + Math.abs(i - 21) * 1.3 + ((i * 19) % 23);
            return (
              <path
                key={i}
                transform={`translate(${i * 4} ${90 - h}) scale(${h / 50})`}
                fill={near}
                d="M0 0L-6 20L-3 19L-10 34L-6 33L-14 50H14L6 33L10 34L3 19L6 20Z"
              />
            );
          })}
        </>
      ) : name === "Mono" || name === "Midnight" ? (
        <>
          <path
            fill={far}
            d="M0 56L23 34L38 44L53 24L94 56L124 28L140 43V86H0Z"
          />
          <path fill={mid} d="M0 39L52 64L69 48L85 54L120 38L140 44V86H0Z" />
          <path fill={near} d="M0 72L43 52L73 68L99 60L140 41V86H0Z" />
        </>
      ) : name === "Ocean" ? (
        <>
          <path fill={far} d="M0 41H140V86H0Z" />
          <path fill={mid} d="M0 42Q28 40 60 57T140 50V86H0Z" />
          <path
            fill={near}
            d="M0 73C64 81 83 29 140 42Q119 45 110 55Q129 50 140 54V86H0Z"
          />
          <path
            fill="none"
            stroke="#fff"
            opacity=".8"
            d="M0 72C64 80 83 28 140 41M64 45H102M78 49H90"
          />
        </>
      ) : name === "Paper" ? (
        <>
          {Array.from({ length: 21 }, (_, i) => (
            <path
              key={i}
              d={`M-5 ${i * 5 - 22} C52 ${i * 2 + 9} 77 ${i * 4 + 63} 146 ${i * 6 - 26}`}
              fill="none"
              stroke={near}
              opacity=".7"
              strokeWidth="1.1"
            />
          ))}
        </>
      ) : (
        <>
          <g
            transform={
              name === "Peach" ? "translate(140 0) scale(-1 1)" : undefined
            }
          >
            <path fill={far} d="M0 41C57 33 63 71 140 34V86H0Z" />
            <path fill={mid} d="M0 67C60 82 78 35 140 47V86H0Z" />
            <path fill={near} d="M0 54Q46 45 86 66T140 76V86H0Z" />
          </g>
        </>
      )}
    </svg>
  );
}
