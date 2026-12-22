import { expect, it } from "vitest";
import { dragIntent, shouldClose } from "./sheetDrag.js";

it("táhne se jen dolů a jen když je obsah úplně nahoře", () => {
  expect(dragIntent({ dx: 0, dy: 4, scrollTop: 0 })).toBe("wait");
  expect(dragIntent({ dx: 1, dy: 12, scrollTop: 0 })).toBe("drag");
  expect(dragIntent({ dx: 1, dy: 12, scrollTop: 30 })).toBe("ignore");
  expect(dragIntent({ dx: 1, dy: -12, scrollTop: 0 })).toBe("ignore");
  expect(dragIntent({ dx: 14, dy: 12, scrollTop: 0 })).toBe("ignore");
});

it("zavře po delším tažení nebo švihnutí, krátké vrátí zpět", () => {
  expect(shouldClose({ dy: 60, height: 600, speed: 0.1 })).toBe(false);
  expect(shouldClose({ dy: 160, height: 600, speed: 0.1 })).toBe(true);
  expect(shouldClose({ dy: 60, height: 600, speed: 0.8 })).toBe(true);
  expect(shouldClose({ dy: 20, height: 600, speed: 2 })).toBe(false);
  expect(shouldClose({ dy: 90, height: 240, speed: 0 })).toBe(true);
});
