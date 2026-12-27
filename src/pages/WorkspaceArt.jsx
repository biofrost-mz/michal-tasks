import { IconImage } from "../design/IconImage.jsx";
import { isIconImage } from "../design/iconImage.js";
import { useId } from "react";
import {
  Aperture, BookOpen, Briefcase, Code2, Compass, Flame, Globe, Heart, Home,
  Layers, Mountain, Orbit, Palette, Rocket, Shield, Sparkles, Zap,
} from "lucide-react";
export const marks = [
  "Forma", "Clona", "Oběžnice", "Vrstvy", "Hory", "Jiskra",
  "Práce", "Start", "Kód", "Kompas", "Domov", "Energie",
  "Osobní", "Design", "Poznámky", "Web", "Rychlost", "Štít",
];
const MARK_ICONS = [
  null, Aperture, Orbit, Layers, Mountain, Sparkles,
  Briefcase, Rocket, Code2, Compass, Home, Flame,
  Heart, Palette, BookOpen, Globe, Zap, Shield,
];
export const variants = [
  ["Smaragd", "#042d28", "#086048", "#0bb981", "#8bffc6", "#e3ff76"],
  ["Safír", "#0c214e", "#124297", "#3784fd", "#68eefb", "#d8ffc5"],
  ["Kosatec", "#291649", "#4c3496", "#876bfc", "#efa8ff", "#ffeedd"],
  ["Malina", "#4e162d", "#912155", "#fb518a", "#ffae8b", "#ffedac"],
  ["Med", "#3e260e", "#8b4b10", "#f0941a", "#ffda55", "#fff6ad"],
  ["Grafit", "#141b29", "#343e51", "#62768a", "#bcc7d6", "#fcfdfc"],
];
export function Mark({ id, size = 34, image }) {
  if (isIconImage(image)) return <IconImage value={image} size={size} />;
  const Icon = MARK_ICONS[id];
  if (Icon) return <Icon size={size} strokeWidth={size <= 18 ? 2.1 : 2.2} aria-hidden="true" />;
  const svgSize = size === 34 ? 48 : size;
  return (
    <svg
      viewBox="0 0 64 64"
      width={svgSize}
      height={svgSize}
      fill="currentColor"
      aria-hidden="true"
    >
      {Array.from({ length: 8 }, (_, i) => (
        <path
          key={i}
          transform={"rotate(" + i * 45 + " 32 32)"}
          d="M32 29L27 12Q26 6 33 4L43 3L35 29Z"
        />
      ))}
    </svg>
  );
}
export function Art({ index, color, pattern = 0 }) {
  const id = useId().replace(/\W/g, "");
  const mix = (weight, right) =>
    "color-mix(in srgb," + color + " " + weight + "%," + right + ")";
  const [base, deep, mid, bright, light] = color
    ? [
        mix(22, "#05101c"),
        mix(53, "#0c1820"),
        color,
        mix(50, "white"),
        mix(20, "white"),
      ]
    : variants[index].slice(1);
  const ref = (name) => "url(#" + id + name + ")";
  return (
    <svg
      className="art"
      viewBox="0 0 1000 200"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id + "bg"} x2="95%" y2="40%">
          <stop stopColor={base} />
          <stop offset=".46" stopColor={deep} />
          <stop offset="1" stopColor={mid} />
        </linearGradient>
        <linearGradient
          id={id + "silk"}
          gradientUnits="userSpaceOnUse"
          x1="385"
          x2="1060"
          y1="200"
          y2="-20"
        >
          {[deep, mid, bright, light, bright, mid, deep, mid, bright].map(
            (c, i) => (
              <stop key={i} offset={i / 8} stopColor={c} />
            ),
          )}
        </linearGradient>
        <linearGradient id={id + "shade"}>
          <stop stopColor={base} />
          <stop offset=".43" stopColor={base} stopOpacity=".83" />
          <stop offset=".70" stopColor={base} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id + "back"} x1="0" y1="30%" x2="75%" y2="80%">
          <stop stopColor={deep} />
          <stop offset=".45" stopColor={mid} />
          <stop offset="1" stopColor={bright} />
        </linearGradient>
      </defs>
      <rect width="1000" height="200" fill={ref("bg")} />
      {pattern === 1 && (
        <g stroke={ref("silk")} fill="none" strokeWidth="3" opacity=".8">
          {Array.from({ length: 42 }, (_, i) => (
            <ellipse
              key={i}
              cx={688 + i * 5}
              cy={198 - i * 3}
              rx={143 + 5 * i}
              ry={90 + 2 * i}
              transform="rotate(-27 737 116)"
            />
          ))}
        </g>
      )}
      {pattern === 0 && (
        <>
          <g fill="none" stroke={ref("back")} strokeWidth="1.1">
            {Array.from({ length: 64 }, (_, i) => (
              <path
                key={i}
                d={`M0 ${240 - i * 3} Q480 ${260 - i * 8} 650 ${150 - i * 3} T1040 ${100 - i * 3}`}
              />
            ))}
          </g>
          <path
            fill={ref("silk")}
            opacity=".88"
            d="M302 210 C526 210 530 -64 720 60 S890 195 1040 -60 L1040 65 C897 275 861 258 743 131 S500 316 302 290Z"
          />
          <g fill="none" stroke={ref("silk")} strokeWidth="1.25">
            {Array.from({ length: 51 }, (_, i) => {
              const t = i / 50;
              return (
                <path
                  key={i}
                  d={`M302 ${210 + t * 80} C526 ${210 + t * 120} ${530 - 60 * t} ${-130 + 340 * t} ${720 + 23 * t} ${60 + 71 * t} S${890 + 5 * t} ${195 + 120 * t} 1040 ${-60 + 125 * t}`}
                />
              );
            })}
          </g>
          <g fill="none" stroke={bright} opacity=".53" strokeWidth="1">
            {Array.from({ length: 29 }, (_, i) => (
              <path
                key={i}
                d={`M380 210 C575 ${160 - i * 4} 670 ${-175 + i * 3} 810 ${-5 + i * 4} S970 ${40 + i * 6} 1050 ${-130 + i * 12}`}
              />
            ))}
          </g>
        </>
      )}
      <rect width="1000" height="200" fill={ref("shade")} />
    </svg>
  );
}
