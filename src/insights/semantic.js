import { inScope } from "./vectorIndex.js";

// Mean pooling over non-padded tokens, then L2 normalization for cosine.
export function pool(values, length) {
  const size = values.length / length;
  const v = new Float32Array(size);
  for (let i = 0; i < values.length; i++) v[i % size] += values[i];
  const norm = Math.hypot(...v) || 1;
  return v.map((x) => x / norm);
}

export function embeddingText(item) {
  return [
    item.title,
    item.text
      .replace(item.title, "")
      .replace(/^[^·]*·/, "")
      .replaceAll("·", " ")
      .trim(),
  ]
    .filter(Boolean)
    .join(". ")
    .slice(0, 420);
}

export async function embed(ort, session, tokenizer, text) {
  const ids = tokenizer.encode(text).ids;
  if (ids.length > 96) ids.splice(95, ids.length - 96);
  const tensor = (arr) =>
    new ort.Tensor("int64", BigInt64Array.from(arr, BigInt), [1, ids.length]);
  const inputs = {
    input_ids: tensor(ids),
    attention_mask: tensor(ids.map(() => 1)),
    token_type_ids: tensor(ids.map(() => 0)),
  };
  const { last_hidden_state: output } = await session.run(inputs);
  return pool(output.data, ids.length);
}

export function hybrid(items, vectors, query, base, scope, text = "") {
  const specific =
    /\d/.test(text) ||
    base.slice(0, 3).some((hit) => hit.reason === "Možný překlep");
  const threshold = specific ? 0.52 : 0.36;
  const hits = new Map(
    base.map((hit, i) => [
      hit.key,
      {
        ...hit,
        score:
          hit.reason === "Přesná fráze"
            ? 3 + hit.score
            : hit.reason === "Možný překlep"
              ? 1.65 + hit.score * 0.4
              : 0.45 / (1 + i / 3) + Math.min(hit.score || 0, 1) * 0.4,
      },
    ]),
  );
  for (let i = 0; i < items.length; i++) {
    const { key, type } = items[i];
    if (!inScope(type, scope)) continue;
    const score = vectors[i].reduce((s, x, j) => s + x * query[j], 0);
    if (score < threshold || (type === "contact" && score < 0.58)) continue;
    const old = hits.get(key);
    hits.set(key, {
      key,
      reason: old?.reason || "Podobný význam · MiniLM",
      score: score * (specific ? 0.48 : 1) + (old?.score || 0),
    });
  }
  return [...hits.values()].sort((a, b) => b.score - a.score).slice(0, 40);
}
