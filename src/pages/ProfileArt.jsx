import { useId } from "react";
const styles = [
  ["#cde9e1", "#f4b38e", "#392b2f", "#18615a"],
  ["#ffdeb4", "#ffc298", "#4b2224", "#e46036"],
  ["#d0e3ff", "#d59976", "#252435", "#435fc1"],
  ["#e1d7fe", "#e49861", "#472531", "#864ebe"],
  ["#ffd7cb", "#f9b882", "#88372a", "#ad4533"],
  ["#c8eedb", "#ffc498", "#b45d24", "#158472"],
  ["#dde4f4", "#ac654b", "#30232b", "#27344f"],
];
const fringe = [
  "M26 50Q17 25 36 20Q49 10 69 21Q84 22 74 52L69 43L66 32Q39 42 32 33Z",
  "M26 50Q13 26 39 15Q55 6 69 22Q82 33 73 53L69 43Q57 37 52 26Q47 39 29 44Z",
  "M25 51Q16 38 24 30Q20 21 32 20Q36 11 46 16Q57 7 63 18Q76 16 76 27Q85 35 74 52L69 42Q58 40 56 33Q50 42 38 36Q35 41 30 39Z",
  "M26 54Q13 24 39 16Q65 7 74 29L76 54L68 38L46 38L43 29L42 38L30 38Z",
  "M25 50Q17 29 31 22L37 19L39 26Q25 37 30 46ZM69 45Q67 27 48 24Q22 28 25 15Q37 19 53 13Q75 10 73 30Q81 34 74 51Z",
  "M24 49Q19 11 46 13Q71 9 77 35L73 56L66 44Q51 40 40 28Q38 37 29 42Z",
  "M26 50Q18 19 44 17Q76 11 76 47L71 45L66 33Q44 38 31 33L29 47Z",
];
export function Face({ p, size = 44 }) {
  const i = p.art;
  const [bg, skin, hair, shirt] = styles[i];
  const specs = [0, 3, 6].includes(i),
    beard = [0, 4].includes(i);
  return (
    <svg
      className="face"
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 100 100"
      style={{ background: bg }}
    >
      <g fill={hair}>
        {i === 1 && (
          <>
            <circle cx="64" cy="18" r="15" />
            <path d="M25 32Q26 60 17 70Q40 85 77 74Q83 51 74 32Z" />
          </>
        )}
        {i === 3 && <path d="M24 26Q35 5 57 13Q73 13 77 32L83 79H17Z" />}
        {i === 5 && (
          <>
            {Array.from({ length: 10 }, (_, k) => (
              <circle
                key={k}
                r="15"
                cx={50 + 24 * Math.sin(k * 0.628)}
                cy={47 + 26 * Math.cos(k * 0.628)}
              />
            ))}
          </>
        )}
      </g>
      <path fill={shirt} d="M6 105Q11 75 40 74H60Q92 76 94 105Z" />
      <path
        d="M32 76Q50 99 68 76"
        fill="none"
        stroke="#fff"
        opacity=".8"
        strokeWidth="3"
      />
      <path fill={skin} d="M41 62H59V77Q51 85 41 77Z" />
      <path fill="#60222a" opacity=".24" d="M41 64H59V70L41 76Z" />
      <g transform={"rotate(" + [-5, 7, 3, -5, 4, -6, 5][i] + " 50 51)"}>
        <g fill={skin}>
          <circle cx="28" cy="49" r="6" />
          <circle cx="72" cy="49" r="6" />
          <path d="M28 37Q28 19 50 19Q72 19 72 37V47Q71 70 50 71Q29 70 28 47Z" />
        </g>
        <path d={fringe[i]} fill={hair} />
        {beard && (
          <path
            d="M28 46Q39 69 50 58Q65 66 72 46Q72 73 50 73Q27 72 28 46Z"
            fill={hair}
          />
        )}
        <g stroke={hair} strokeLinecap="round" fill="none" strokeWidth="2">
          <path d="M35 44Q39 42 43 43M57 43Q61 42 65 44" />
          <path d="M50 49L48 55L51 55" stroke="#ab5849" strokeWidth="1.5" />
          <path d="M45 60Q50 65 55 60" stroke={beard ? "#fff" : hair} />
        </g>
        <g fill="#251920">
          <ellipse cx="40" cy="49" rx="1.8" ry="2.6" />
          <ellipse cx="60" cy="49" rx="1.8" ry="2.6" />
        </g>
        {specs ? (
          <g fill="none" stroke="#211f2d" strokeWidth="2.2">
            <circle cx="39" cy="49" r="8" />
            <circle cx="61" cy="49" r="8" />
            <path d="M47 48H53M31 47L26 45M69 47L74 45" />
          </g>
        ) : (
          <g fill="#d64c3c" opacity=".32">
            <ellipse cx="35" cy="55" rx="4" ry="2" />
            <ellipse cx="65" cy="55" rx="4" ry="2" />
          </g>
        )}
        {[1, 3, 5].includes(i) && (
          <g fill="#fff2b6">
            <circle cx="25" cy="54" r="2.2" />
            <circle cx="75" cy="54" r="2.2" />
          </g>
        )}
      </g>
    </svg>
  );
}
const palettes = [
  ["#063c37", "#0c8060", "#34ce90", "#b5fba6", "#85efca"],
  ["#132866", "#1a69bf", "#38bfd6", "#affbe3", "#9ab9ff"],
  ["#8b3618", "#f07838", "#ffa740", "#ffe796", "#ffe3ca"],
  ["#372472", "#704acb", "#b28bfb", "#f7caff", "#8ac7ff"],
  ["#7d1940", "#d93a64", "#ff868b", "#ffe7cd", "#feb7f3"],
  ["#162023", "#405256", "#9db0b1", "#f4f3e7", "#c7d7de"],
];
export function Banner({ theme = 0, tiny = false }) {
  const id = useId().replace(/[^a-z0-9]/gi, "");
  const [a, b, c, d, e] = palettes[theme];
  const ref = (k) => "url(#" + id + k + ")";
  return (
    <svg
      className="art"
      viewBox="0 0 480 190"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        {[
          [a, b, c, d],
          [b, c, d, e],
          [a, b, c, b],
          [e, d, c, b],
        ].map((set, n) => (
          <linearGradient
            key={n}
            id={id + n}
            x1={n % 2 ? ".85" : "0"}
            x2={n % 2 ? ".04" : ".9"}
            y1="0"
            y2="1"
          >
            {set.map((color, i) => (
              <stop key={i} offset={[0, 0.36, 0.78, 1][i]} stopColor={color} />
            ))}
          </linearGradient>
        ))}
        <radialGradient id={id + "g"}>
          <stop stopColor={d} />
          <stop offset="1" stopColor={d} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="480" height="190" fill={ref(0)} />
      <g transform={theme % 2 ? "translate(480 0) scale(-1 1)" : ""}>
        <ellipse
          cx="92"
          cy="142"
          rx="249"
          ry="172"
          fill={ref("g")}
          opacity=".76"
        />
        <path fill={ref(2)} d="M-20 1Q120 111 231 51T526 16V220H-20Z" />
        <path
          fill={ref(1)}
          d="M-16 67C100 193 233 11 347 68S440 169 500 135V230H-16Z"
        />
        <path
          fill={ref(3)}
          d="M-40 160C108 154 174 -12 337 84Q437 163 520 45V220H-40Z"
        />
        <path
          fill={ref(0)}
          d="M-40 138C161 27 174 255 341 111Q456 9 530 134V204H-30Z"
        />
        <g
          fill="none"
          stroke="#fff"
          opacity=".49"
          strokeWidth={tiny ? 2 : 0.73}
        >
          {Array.from({ length: tiny ? 13 : 51 }, (_, i) => {
            const k = i * (tiny ? 4 : 1);
            return (
              <path
                key={i}
                d={`M-20 ${7 + k * 2.7} C 98 ${134 + k} 175 ${-94 + k * 6} 277 ${43 + k * 2.9} S 394 ${150 - k * 4} 510 ${26 + k * 3}`}
              />
            );
          })}
        </g>
        <path
          fill={ref(1)}
          d="M-20 228C140 127 214 270 382 143Q490 55 515 90V210H-20Z"
          opacity=".73"
        />
      </g>
    </svg>
  );
}
