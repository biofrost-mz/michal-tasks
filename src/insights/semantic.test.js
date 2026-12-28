import { expect, test } from "vitest";
import { pool, hybrid, embed, embeddingText } from "./semantic.js";

const items = [
  { type: "task", key: "task/a" },
  { type: "note", key: "note/b" },
  { type: "task", key: "task/c" },
];
const vectors = [
  [0, 1],
  [1, 0],
  [0.8, 0.6],
];

test("pooling normalizuje i více tokenů a zvládne nulový vektor", () => {
  expect([...pool([1, 2, 2, 2], 2)]).toEqual([...new Float32Array([0.6, 0.8])]);
  expect([...pool([0, 0], 1)]).toEqual([0, 0]);
});

test("omezení délky zachová koncový token a masku", async () => {
  const tokenizer = {
    encode: () => ({ ids: Array.from({ length: 120 }, (_, i) => i) }),
  };
  class Tensor {
    constructor(type, data) {
      this.data = data;
    }
  }
  const session = {
    run: async ({ input_ids, attention_mask }) => {
      expect(input_ids.data).toHaveLength(96);
      expect(input_ids.data.at(-1)).toBe(119n);
      expect(attention_mask.data.every((v) => v === 1n)).toBe(true);
      return { last_hidden_state: { data: new Float32Array(96).fill(1) } };
    },
  };
  expect([...(await embed({ Tensor }, session, tokenizer, "dotaz"))]).toEqual([
    1,
  ]);
});

test("text nezdvojuje název a ignoruje další metadata", () => {
  expect(
    embeddingText({ title: "Web", text: "Úkol · Web · Test", private: "xxx" }),
  ).toBe("Web. Test");
});
test("význam respektuje filtr i při vyšší podobnosti zápisu", () => {
  expect(hybrid(items, vectors, [1, 0], [], "task").map((x) => x.key)).toEqual([
    "task/c",
  ]);
});
test("přesná shoda zůstává první, bez duplicit a bez změny původního seznamu", () => {
  const base = [
    { key: "task/a", score: 2, reason: "Přesná fráze" },
    { key: "task/c", score: 0.1, reason: "Podobný zápis" },
  ];
  const result = hybrid(items, vectors, [1, 0], base, "all");
  expect(result.map((x) => x.key)).toEqual(["task/a", "task/c", "note/b"]);
  expect(base[1].score).toBe(0.1);
});
