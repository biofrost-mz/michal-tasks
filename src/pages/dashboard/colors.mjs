const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function luminance(hex) {
  const [r, g, b] = rgb(hex)
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function ink(hex) {
  return luminance(hex) > 0.18 ? "#000000" : "#ffffff";
}
export function readable(hex, dark) {
  const values = rgb(hex);
  for (let i = 0; i <= 100; i += 2) {
    const c =
      "#" +
      values
        .map((n) =>
          Math.round(n + (((dark ? 255 : 0) - n) * i) / 100)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("");
    if (dark ? luminance(c) >= 0.33 : luminance(c) <= 0.14) return c;
  }
}
