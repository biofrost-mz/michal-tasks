import { Building2, UserRound, Users, CodeXml, Briefcase, Palette, Globe, Phone, Store, Star } from "lucide-react";
import { IconImage, IconUpload } from "../../design/IconImage.jsx";
import { isIconImage } from "../../design/iconImage.js";
import { readable } from "./color.js";

const symbols = {
  company: [Building2, "Firma"], person: [UserRound, "Osoba"], team: [Users, "Tým"],
  code: [CodeXml, "Vývoj"], work: [Briefcase, "Práce"], design: [Palette, "Design"],
  web: [Globe, "Web"], phone: [Phone, "Telefon"], shop: [Store, "Obchod"], star: [Star, "Hvězda"],
};
const colors = { company: "#2869ce", person: "#00855d", team: "#7552cf" };
const palette = { ...colors, orange: "#c36028", pink: "#c54574", olive: "#588026" };
const names = ["Modrá", "Zelená", "Fialová", "Oranžová", "Růžová", "Olivová"];
const tone = (entry) => /^#[0-9a-f]{6}$/i.test(entry.color) ? entry.color : colors[entry.kind];
export function ContactMark({ entry }) {
  const color = tone(entry);
  const [SymbolIcon] = Object.hasOwn(symbols, entry.icon) ? symbols[entry.icon] : symbols[entry.kind];
  return <i className="dir-mark" aria-hidden="true" style={{
    "--dir-tone": color, "--dir-ink": 'light-dark(' + readable(color,false) + ',' + readable(color,true) + ')',
  }}>
    {isIconImage(entry.icon) ? <IconImage value={entry.icon} size={26}/> : <SymbolIcon size={19}/>}
  </i>;
}

export function ContactStyle({ entry, patch }) {
  return <details className="dir-style">
    <summary><ContactMark entry={entry}/> Piktogram a barva</summary>
    <div className="dir-choices">
      {Object.entries(symbols).map(([key,[_Glyph,label]]) => <button key={key} type="button"
        aria-label={"Piktogram · " + label} aria-pressed={(entry.icon || entry.kind) === key}
        onClick={() => patch({ icon: key === entry.kind ? null : key })}><_Glyph size={18}/></button>)}
    </div>
    <div className="dir-choices">
      {Object.values(palette).map((color,i) => <button type="button" key={color}
        aria-label={"Barva · " + names[i]} aria-pressed={tone(entry) === color}
        onClick={() => patch({ color })}><i style={{ backgroundColor: color }}/></button>)}
      <input type="color" aria-label="Vlastní barva" value={tone(entry)} onChange={e => patch({ color: e.target.value })}/>
    </div>
    <IconUpload value={entry.icon} reset={null} onChange={(icon) => patch({ icon })}/>
  </details>;
}
