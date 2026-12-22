import { STATUSES } from "../../constants.js";

export function StatusGlyph({status,size=20}) {
  const key=STATUSES[status]?status:"todo";
  return <svg viewBox="0 0 24 24" width={size} height={size} className="td-status-glyph" data-status={key} aria-hidden="true"><circle cx="12" cy="12" r="9.2" fill={key==="done"?"currentColor":"none"} stroke="currentColor" strokeWidth="1.7"/>{key==="doing"&&<path d="M12 5.9a6.1 6.1 0 0 1 0 12.2Z" fill="currentColor"/>}{key==="waiting"&&<circle cx="12" cy="12" r="6" fill="currentColor"/>}{key==="done"&&<path d="m7.8 12.2 2.8 2.7 5.8-6" stroke="var(--zt-panel, white)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>}</svg>;
}
