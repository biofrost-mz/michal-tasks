import { useState } from "react";
import {
  CircleCheck,
  Headphones,
  Video,
  Coffee,
  Crown,
  Shield,
  UserRound,
  ClipboardCheck,
  Layers,
  Clock3,
  Mail,
  Eye,
} from "lucide-react";
import { SegmentedControl } from "../design/Controls.jsx";
import { Face, Banner } from "./ProfileArt.jsx";
import {
  initials,
  hours,
  states,
  timeLabel,
} from "../context/profilePreferences.js";

const symbols = [CircleCheck, Headphones, Video, Coffee];
export function Portrait({ art, name, size = 44 }) {
  return art === 7 ? (
    <span
      className="pf-initials"
      style={{ width: size, height: size, fontSize: size * 0.35 }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  ) : (
    <Face p={{ art }} size={size} />
  );
}
export function Status({ code, until }) {
  const Symbol = symbols[code];
  return (
    <span className="pf-status" data-status={code}>
      <Symbol />
      {states[code]}
      {until && " do " + timeLabel(until)}
    </span>
  );
}
const views = [
  {
    value: "profile",
    label: (
      <b>
        <UserRound />
        Profil
      </b>
    ),
  },
  {
    value: "task",
    label: (
      <b>
        <ClipboardCheck />
        Úkol
      </b>
    ),
  },
];
export default function ProfileCard({ profile: p, email, role, workspace }) {
  const [view, setView] = useState("profile");
  const name = p.name.trim() || "Tvoje jméno";
  const Role =
    role === "vlastník" ? Crown : role === "správce" ? Shield : UserRound;
  const status = p.shareStatus && <Status code={p.status} until={p.until} />;
  return (
    <section className="pf-card" aria-label="Náhled vizitky">
      <div className="pf-banner">
        <Banner theme={p.theme} />
        <SegmentedControl
          options={views}
          label="Typ náhledu"
          value={view}
          onChange={setView}
        />
      </div>
      {view === "profile" ? (
        <div className="pf-bio">
          <div className="pf-spread">
            <Portrait art={p.art} name={name} size={86} />
            <span className="pf-role">
              <Role />
              {role}
            </span>
          </div>
          <h3>{name}</h3>
          {p.title && <p>{p.title}</p>}
          {status}
          {p.shareStatus && p.note && <p>{p.note}</p>}
          {((p.shareMail && email) || p.shareTime) && (
            <div className="pf-contact">
              {p.shareMail && email && (
                <span>
                  <Mail />
                  {email}
                </span>
              )}
              {p.shareTime && (
                <span>
                  <Clock3 />
                  {hours(p)}
                </span>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="pf-task">
          <small>
            <Layers />
            {workspace}
          </small>
          <h3>Doladit návrh webu</h3>
          <div>
            <Portrait art={p.art} name={name} />
            <span>
              <strong>{name}</strong>
              <small>Řešitel</small>
            </span>
          </div>
          {status}
        </div>
      )}
      <small className="pf-caption">
        <Eye /> {view === "task" ? "Ukázka úkolu" : "Náhled vizitky"} · jen pro
        tebe
      </small>
    </section>
  );
}
