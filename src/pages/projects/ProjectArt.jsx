import { IconImage } from "../../design/IconImage.jsx";
import { isIconImage } from "../../design/iconImage.js";
import { createElement, useId, useSyncExternalStore } from "react";
import {
  Layers, BookOpen, Coffee, CodeXml, Camera, House,
  Briefcase, Rocket, Compass, Flame, Heart, Palette,
  Globe, Zap, Shield, Star, Target, Folder,
} from "lucide-react";
export const colors = [
  "#00855d",
  "#7552cf",
  "#c36028",
  "#2869ce",
  "#c54574",
  "#588026",
];
export const icons = [Layers, BookOpen, Coffee, CodeXml, Camera, House];

export const PROJECT_ICON_OPTIONS = [
  { key: "layers", label: "Vrstvy", Icon: Layers },
  { key: "book-open", label: "Kniha", Icon: BookOpen },
  { key: "coffee", label: "Káva", Icon: Coffee },
  { key: "code-xml", label: "Kód", Icon: CodeXml },
  { key: "camera", label: "Fotoaparát", Icon: Camera },
  { key: "house", label: "Dům", Icon: House },
  { key: "briefcase", label: "Práce", Icon: Briefcase },
  { key: "rocket", label: "Start", Icon: Rocket },
  { key: "compass", label: "Kompas", Icon: Compass },
  { key: "flame", label: "Energie", Icon: Flame },
  { key: "heart", label: "Osobní", Icon: Heart },
  { key: "palette", label: "Design", Icon: Palette },
  { key: "globe", label: "Web", Icon: Globe },
  { key: "zap", label: "Rychlost", Icon: Zap },
  { key: "shield", label: "Štít", Icon: Shield },
  { key: "star", label: "Priorita", Icon: Star },
  { key: "target", label: "Cíl", Icon: Target },
  { key: "folder", label: "Složka", Icon: Folder },
];

const PROJECT_ICON_MAP = Object.fromEntries(
  PROJECT_ICON_OPTIONS.map((o) => [o.key, o.Icon]),
);

const ICON_STORAGE_PREFIX = "zentero.project-icon:";
const ICON_EVENT = "zentero:project-icon";

export function readLocalProjectIcon(projectId) {
  if (!projectId) return null;
  try {
    const val = localStorage.getItem(ICON_STORAGE_PREFIX + projectId);
    return val && PROJECT_ICON_MAP[val] ? val : null;
  } catch {
    return null;
  }
}

export function saveLocalProjectIcon(projectId, iconKey) {
  if (!projectId) return;
  try {
    if (iconKey && PROJECT_ICON_MAP[iconKey]) {
      localStorage.setItem(ICON_STORAGE_PREFIX + projectId, iconKey);
    } else {
      localStorage.removeItem(ICON_STORAGE_PREFIX + projectId);
    }
    window.dispatchEvent(new Event(ICON_EVENT));
  } catch {
    /* soukromý režim */
  }
}

let iconVersion = 0;
function subscribeProjectIcons(cb) {
  const onChange = () => {
    iconVersion += 1;
    cb();
  };
  window.addEventListener(ICON_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(ICON_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useProjectIconVersion() {
  return useSyncExternalStore(
    subscribeProjectIcons,
    () => iconVersion,
    () => 0,
  );
}

export function resolveProjectIcon(project, fallbackIndex = 0) {
  const key = project?.icon || readLocalProjectIcon(project?.id);
  return (key && PROJECT_ICON_MAP[key]) || icons[fallbackIndex] || Layers;
}

export function ProjectIcon({ project, fallbackIndex = 0, size = 20, strokeWidth, style }) {
  useProjectIconVersion();
  if (isIconImage(project?.icon)) return <IconImage value={project.icon} size={size} />;
  const IconComp = resolveProjectIcon(project, fallbackIndex);
  return createElement(IconComp, {
    size,
    ...(strokeWidth ? { strokeWidth } : {}),
    ...(style ? { style } : {}),
    "aria-hidden": true,
  });
}
// themed: kresba v barvě zvolené ve Vzhledu (Upozornění, revize), jinak barva projektu.
export function Art({ i, themed = false }) {
  const c = themed ? "var(--accent-deep, #00855d)" : colors[i],
    id = useId();
  return (
    <svg
      className="art"
      viewBox="0 0 400 112"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x2="1" y2=".3">
          <stop stopColor={c} />
          <stop
            offset="1"
            stopColor={
              themed ? "var(--hero-solid)" : [
                "#032f31",
                "#302069",
                "#ffb555",
                "#0b285a",
                "#491846",
                "#123939",
              ][i]
            }
          />
        </linearGradient>
      </defs>
      <path fill={"url(#" + id + ")"} d="M0 0H400V112H0Z" />
      {i === 0 &&
        Array.from({ length: 65 }, (_, j) => (
          <path
            key={j}
            d={`M-5 ${102 - j} C137 ${190 - j * 2.7} 210 ${-160 + j * 4.8} 405 ${52 - j * 1.6}`}
            fill="none"
            stroke={themed ? "var(--hero-bright)" : "#99ffd0"}
            opacity={0.22 + j / 125}
            strokeWidth=".8"
          />
        ))}
      {i === 1 &&
        Array.from({ length: 26 }, (_, j) => (
          <path
            key={j}
            d={`M${85 + j * 7} 120 l${60 + j * 2} -132 h64 l-47 132`}
            fill={j % 2 ? "#b7a3ff" : "#493392"}
            fillOpacity=".14"
            stroke="#e6dfff"
            strokeOpacity=".44"
          />
        ))}
      {i === 2 && (
        <>
          <circle cx="271" cy="50" r="32" fill="#ffeaab" />
          {Array.from({ length: 9 }, (_, j) => (
            <path
              key={j}
              d={`M0 ${32 + j * 8} Q100 ${-15 + j * 19} 220 ${72 + j * 5} T410 ${35 + j * 10}V120H0`}
              fill={
                [
                  "#f88c39",
                  "#f47d31",
                  "#e86725",
                  "#d85323",
                  "#bf4525",
                  "#ae3522",
                  "#802c26",
                  "#652423",
                  "#4b1b20",
                ][j]
              }
            />
          ))}
        </>
      )}
      {i === 3 &&
        Array.from({ length: 42 }, (_, j) => (
          <ellipse
            key={j}
            cx={246 + j * 2.2}
            cy="55"
            rx={119 - j * 1.6}
            ry="56"
            transform={"rotate(" + (-32 + j * 2.2) + " 260 55)"}
            stroke="#91edff"
            opacity=".54"
            fill="none"
          />
        ))}
      {i === 4 &&
        Array.from({ length: 38 }, (_, j) => (
          <circle
            key={j}
            cx={230 + j * 1.5}
            cy={113 - j}
            r={144 - j * 3.2}
            stroke="#ffdada"
            fill="#ff9587"
            fillOpacity=".046"
            strokeOpacity=".45"
          />
        ))}
      {i === 5 &&
        Array.from({ length: 34 }, (_, j) => (
          <path
            key={j}
            d={`M${20 + j * 6} 118 L${202 + j * 4} ${-45 + j * 2} L${380 + j * 4} 118`}
            fill="#cdff72"
            fillOpacity=".055"
            stroke="#dcffa0"
            strokeOpacity=".46"
          />
        ))}
    </svg>
  );
}
