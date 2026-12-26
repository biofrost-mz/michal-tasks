import { LockKeyhole } from "lucide-react";
import { MARK_PATHS } from "../brand/ZenteroLogo.jsx";
// Ikona aplikace v náhledech oznámení: znak z brand kitu na podkladu Dark Forest (jako ikona na ploše).
export function Logo({ size = 26, app = false }) {
  return (
    <svg className={app ? "app-icon" : "logo"} width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill={app ? "#10271e" : "var(--fg)"} />
      <g transform="translate(9.6 9.6) scale(0.7)">
        {MARK_PATHS.map((d) => <path key={d.slice(0, 12)} d={d} fill={app ? "#49e68a" : "var(--surface)"} />)}
      </g>
    </svg>
  );
}
export function Wallpaper() {
  return (
    <svg
      className="dn-art"
      viewBox="0 0 440 500"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x2=".95" y2="1">
          <stop stopColor="var(--a)" />
          <stop offset=".45" stopColor="var(--b)" />
          <stop offset=".77" stopColor="var(--c)" />
          <stop offset="1" stopColor="var(--d)" />
        </linearGradient>
        <linearGradient id="curl" x1=".8" x2=".34" y1=".1" y2="1">
          <stop stopColor="var(--glow)" />
          <stop offset=".35" stopColor="var(--c)" />
          <stop offset=".68" stopColor="var(--b)" />
          <stop offset="1" stopColor="var(--a)" />
        </linearGradient>
        <linearGradient id="silk" x1=".23" y1=".18" x2=".85" y2=".84">
          <stop stopColor="var(--d)" />
          <stop offset=".32" stopColor="var(--c)" />
          <stop offset=".6" stopColor="var(--e)" />
          <stop offset=".92" stopColor="var(--a)" />
        </linearGradient>
        <linearGradient id="base" x1=".24" y1=".47" x2=".4" y2="1">
          <stop stopColor="var(--glow)" />
          <stop offset=".32" stopColor="var(--d)" />
          <stop offset=".75" stopColor="var(--c)" />
          <stop offset="1" stopColor="var(--b)" />
        </linearGradient>
        <radialGradient id="halo">
          <stop stopColor="var(--glow)" stopOpacity=".93" />
          <stop offset="1" stopColor="var(--glow)" stopOpacity="0" />
        </radialGradient>
        <filter id="grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".7"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
      </defs>
      <path fill="url(#sky)" d="M0 0h440v500H0z" />
      <ellipse cx="432" cy="210" rx="240" ry="260" fill="url(#halo)" />
      <path fill="url(#curl)" d="M-50 71 C85 322 312 275 504 140 V590 H-50Z" />
      <path
        fill="url(#silk)"
        d="M-60 233 C175 389 148 169 484 95 Q325 137 313 273 T-60 578Z"
      />
      <path fill="url(#base)" d="M-31 305 C177 407 276 144 500 198 V566H-31Z" />
      <path
        fill="url(#curl)"
        d="M-22 427 C240 232 340 471 521 212 V591 H-22Z"
      />
      <g fill="none" stroke="#fff" strokeWidth=".66" opacity=".23">
        {Array.from({ length: 42 }, (_, i) => (
          <path
            key={i}
            d={`M-60 ${233 + i * 4} C${175 + i * 3} ${389 - i} ${148 + i * 2} ${169 + i * 4} 484 ${95 + i * 2}`}
          />
        ))}
      </g>
      <path
        fill="url(#silk)"
        d="M-15 468 C180 307 333 563 475 316 V540 H-15Z"
      />
      <path fill="url(#halo)" d="M-40 478 C161 264 328 543 494 365V510H-40Z" />
      <path d="M0 0h440v500H0z" filter="url(#grain)" opacity=".065" />
    </svg>
  );
}
export function MailPreview({ digest, date, time }) {
  return (
    <div className="dn-mail">
      <div className="dn-sender">
        <Logo app size={36} />
        <div>
          Zentero<small>Ukázkový e-mail</small>
        </div>
        <time>{time}</time>
      </div>
      <div className="dn-letter">
        <div className={digest ? "dn-digest-heading" : undefined}>
          <span className="dn-date">{date}</span>
          <h3>{digest ? "Denní přehled" : "Připomínka úkolu"}</h3>
          {digest && <div>1 po termínu · 3 dnes · 0 zítra</div>}
        </div>
        {digest ? (
          <>
            {[
              ["Po termínu", "Schválit podobu menu"],
              ["Dnes", "Připravit návrh nového webu"],
              ["Dnes", "Doladit ikony v mobilní verzi"],
              ["Dnes", "Vybrat titulní fotografii"],
            ].map(([when, title]) => (
              <div className="dn-mail-task" key={title}>
                <span>{title}</span>
                <small>{when}</small>
              </div>
            ))}
          </>
        ) : (
          <>
            <p>Připomínáme ti úkol ze Studia Forma.</p>
            <div className="dn-mail-note">
              <b>Připravit návrh nového webu</b>
              <span>Rozpracováno · Vysoká priorita</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
export function PushPreview({ digest, date, time, privateMode }) {
  return (
    <div className="dn-lock">
      <Wallpaper />
      <div className="dn-lock-time">
        <LockKeyhole size={17} fill="currentColor" />
        <span>{date}</span>
        <time>{time}</time>
      </div>
      <div className="dn-message">
        <Logo app size={42} />
        <div>
          <div className="dn-message-meta">
            Zentero <small>teď</small>
          </div>
          <b>
            {privateMode
              ? "Nové upozornění"
              : digest
                ? "Denní souhrn"
                : "Připravit návrh nového webu"}
          </b>
          {!privateMode && (
            <span>{digest ? "3 úkoly na dnes" : "Připomínka úkolu"}</span>
          )}
        </div>
      </div>
      <div className="dn-home-bar" />
    </div>
  );
}
