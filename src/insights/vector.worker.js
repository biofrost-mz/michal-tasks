import { vectorIndex, nearest } from "./vectorIndex.js";
let index;
self.onmessage = ({ data }) => {
  if (data.items) {
    index = vectorIndex(data.items);
    return;
  }
  self.postMessage({
    id: data.id,
    query: data.query,
    scope: data.scope,
    hits: nearest(index, data.query, 40, data.scope),
  });
};
