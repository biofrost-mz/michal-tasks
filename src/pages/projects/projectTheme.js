import { colors } from "./ProjectArt.jsx";
export const theme = (p) => {
  const idx = colors.findIndex(
    (c) => c.toLowerCase() === p.color?.toLowerCase(),
  );
  return idx >= 0
    ? idx
    : Array.from(p.id).reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 6, 0);
};
