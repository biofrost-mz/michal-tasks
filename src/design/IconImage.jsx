import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { isIconImage, thumbnail } from "./iconImage.js";
import "./icon-image.css";

export function IconImage({ value, size = 20 }) {
  return isIconImage(value) ? <img alt="" className="zt-thumbnail" width={size} height={size} src={value} /> : null;
}

export function IconUpload({ value, onChange, reset = "" }) {
  const input = useRef(null);
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const custom = isIconImage(value);
  async function pick(event) {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = "";
    wait(true);
    warn("");
    try {
      const result = await thumbnail(file);
      if (input.current) onChange(result);
    } catch (e) {
      warn(e.name === "Error" ? e.message : "Obrázek se nepodařilo načíst.");
    } finally { wait(false); }
  }
  return <div className="zt-icon-upload">
    <input hidden ref={input} type="file" aria-label="Soubor piktogramu" accept="image/png,image/jpeg,image/webp" onChange={pick}/>
    <button type="button" disabled={busy} onClick={() => input.current.click()}>
      {custom ? <IconImage value={value} size={30}/> : <ImagePlus size={18}/>}
      {busy ? "Zmenšuji…" : custom ? "Změnit obrázek" : "Vlastní obrázek"}
    </button>
    {custom && <button type="button" disabled={busy} aria-label="Odebrat obrázek" onClick={() => onChange(reset)}><Trash2 size={17}/></button>}
    {error && <small role="alert">{error}</small>}
  </div>;
}
