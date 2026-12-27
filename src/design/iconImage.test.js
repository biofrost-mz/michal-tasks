import { expect, it } from "vitest";
import { isIconImage, thumbnail } from "./iconImage.js";

it("ikona přijímá jen malé lokální rastrové náhledy", () => {
  for (const type of ["png", "webp"])
    expect(isIconImage("data:image/" + type + ";base64,AAAA")).toBe(true);
  for (const value of ["https://example.com/image.png", "data:image/svg+xml;base64,AAAA",
    "data:image/png;base64," + "A".repeat(8192), null, "rocket", "data:image/png;base64,?"])
    expect(isIconImage(value)).toBe(false);
});
it("odmítne nevyhovující soubor ještě před dekódováním", async () => {
  await expect(thumbnail({type:"image/svg+xml",size:5})).rejects.toThrow("PNG");
  await expect(thumbnail({type:"image/png",size:9*1024**2})).rejects.toThrow("8 MB");
});
