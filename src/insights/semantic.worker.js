import * as ort from "onnxruntime-web/wasm";
import wasm from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";
import { Tokenizer } from "@huggingface/tokenizers";
import { embed, embeddingText, hybrid } from "./semantic.js";

import { readModelFile } from "./modelDownload.js";

const sizes = {
  "tokenizer.json": 17082913,
  "tokenizer_config.json": 496,
  "onnx/model_quantized.onnx": 118308126,
};
const total = Object.values(sizes).reduce((sum, size) => sum + size, 0);
let loaded = 0,
  lastPercent = -1;
const root =
  "https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/resolve/2c4055b12046f11709e9df2c122e59ffbdc2f900/";
async function asset(file, hash) {
  const url = root + file;
  const response = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "force-cache",
    signal: AbortSignal.timeout(180000),
  });
  if (!response.ok) throw Error("Download failed");
  const bytes = await readModelFile(response, sizes[file], (offset) => {
    const download = Math.floor((100 * (loaded + offset)) / total);
    if (download !== lastPercent) {
      self.postMessage({ download });
      lastPercent = download;
    }
  });
  loaded += bytes.length;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (
    Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("") !== hash
  )
    throw Error("Unexpected model");
  return file.endsWith(".json")
    ? JSON.parse(new TextDecoder().decode(bytes))
    : bytes;
}

let latest, items, run;
const vectors = [];
async function initialize() {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href };
  const tokenizer = new Tokenizer(
    await asset(
      "tokenizer.json",
      "b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441",
    ),
    await asset(
      "tokenizer_config.json",
      "3f5961b9ac86288cccdb97f32fb848d6187c78e1603958c53f3ea1f296b7d8a2",
    ),
  );
  const model = await asset(
    "onnx/model_quantized.onnx",
    "66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc",
  );
  const session = await ort.InferenceSession.create(model, {
    executionProviders: ["wasm"],
  });
  const encode = (text) => embed(ort, session, tokenizer, text);
  self.postMessage({ progress: 0 });
  for (const item of items) {
    vectors.push(await encode(embeddingText(item)));
    if (vectors.length % 10 === 0)
      self.postMessage({
        progress: Math.floor((100 * vectors.length) / items.length),
      });
  }
  run = encode;
  self.postMessage({ progress: 100 });
  await search();
}
let busy = false;
async function search() {
  if (!run || busy) return;
  busy = true;
  while (latest) {
    const { query, id, scope, hits } = latest;
    latest = null;
    const embedding = await run(query);
    self.postMessage({
      id,
      hits: hybrid(items, vectors, embedding, hits, scope),
    });
  }
  busy = false;
}
self.onmessage = async ({ data }) => {
  try {
    if (data.items) {
      items = data.items;
      await initialize();
    } else {
      latest = data;
      await search();
    }
  } catch {
    self.postMessage({ error: true });
  }
};
