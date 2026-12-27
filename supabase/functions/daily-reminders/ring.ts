import { Buffer } from "node:buffer";
import { deflateSync, inflateSync } from "node:zlib";
import { ringFont } from "./ring-font.ts";

export const ringColors = ["#ffa2af", "#7bf0af", "#9bc5ff"] as const;
export const ringContentId = "zentero-digest-ring";
const size = 152;
const centerColor = [6, 56, 40];
const palette = ringColors.map(color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)));
const masks = Object.fromEntries(Object.entries(ringFont).map(([text, glyph]) => [
  text, { ...glyph, pixels: inflateSync(Buffer.from(glyph.alpha, "base64")) },
]));

// PNG chunks use CRC-32 over their type and contents.
function chunk(type: string, data: Buffer) {
  const payload = Buffer.concat([Buffer.from(type, "ascii"), data]);
  let crc = 0xffffffff;
  for (const byte of payload) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  const header = Buffer.alloc(4);
  const checksum = Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  checksum.writeUInt32BE((~crc) >>> 0);
  return Buffer.concat([header, payload, checksum]);
}

export function digestRingPng(counts: readonly [number, number, number], label: string) {
  const total = counts[0] + counts[1] + counts[2];
  const firstEnd = counts[0] / total;
  const secondEnd = (counts[0] + counts[1]) / total;
  // Each scanline begins with 0 for the PNG "None" filter.
  const stride = size * 4 + 1;
  const pixels = Buffer.alloc(size * stride);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - size / 2;
      const dy = y + 0.5 - size / 2;
      const radius = Math.hypot(dx, dy);
      const angle = (Math.atan2(dx, -dy) / (2 * Math.PI) + 1) % 1;
      const color = palette[angle < firstEnd ? 0 : angle < secondEnd ? 1 : 2];
      const offset = y * stride + 1 + x * 4;
      const edgeMix = Math.min(1, Math.max(0, radius - 65.5));
      for (let channel = 0; channel < 3; channel++) {
        pixels[offset + channel] = Math.round(centerColor[channel] * (1 - edgeMix) + color[channel] * edgeMix);
      }
      pixels[offset + 3] = Math.round(255 * Math.min(1, Math.max(0, 76 - radius)));
    }
  }

  function drawText(parts: string[], top: number, maxWidth: number) {
    const glyphs = parts.map(part => masks[part]);
    const width = glyphs.reduce((sum, glyph) => sum + glyph.width, 0);
    const scale = Math.min(1, maxWidth / width);
    let left = (size - width * scale) / 2;
    for (const glyph of glyphs) {
      for (let y = top; y < top + glyph.height * scale; y++) {
        for (let x = Math.ceil(left); x < left + glyph.width * scale; x++) {
          const index = Math.floor((y - top) / scale) * glyph.width + Math.floor((x - left) / scale);
          const alpha = glyph.pixels[index] / 255;
          const offset = y * stride + 1 + x * 4;
          for (let channel = 0; channel < 3; channel++) {
            pixels[offset + channel] = Math.round(pixels[offset + channel] * (1 - alpha) + 255 * alpha);
          }
        }
      }
      left += glyph.width * scale;
    }
  }

  drawText([...String(total)], 27, 105);
  drawText([label], 81, 102);

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // Eight bits per channel.
  header[9] = 6; // RGBA.
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]).toString("base64");
}
