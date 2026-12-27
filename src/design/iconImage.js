// Only small raster thumbnails cross the workspace boundary. No remote URLs or SVG.
export function isIconImage(value) {
  return typeof value === "string" && value.length <= 8192 &&
    /^data:image\/(?:webp|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export async function thumbnail(file) {
  if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size > 8 * 1024 ** 2)
    throw Error("Vyber PNG, JPG nebo WebP do 8 MB.");
  const source = new Image();
  const url = URL.createObjectURL(file);
  try {
    source.src = url;
    await source.decode();
    const canvas = document.createElement("canvas");
    for (const size of [96, 64, 48, 32]) {
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      const scale = size / Math.max(source.width, source.height);
      const w = source.width * scale, h = source.height * scale;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(source, (size-w)/2, (size-h)/2, w, h);
      const data = canvas.toDataURL("image/webp", 0.88);
      if (isIconImage(data)) return data;
    }
  } finally {
    URL.revokeObjectURL(url);
  }
  throw Error("Obrázek nelze zmenšit.");
}
