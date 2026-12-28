import { useEffect, useMemo, useRef, useState } from "react";
import { ranked } from "./intelligence.js";
import { inScope } from "./vectorIndex.js";
export function useVectorHits(
  rows,
  extras,
  entries,
  links,
  query,
  scope = "all",
  enabled = true,
  neural = false,
  cacheScope = null,
) {
  const items = useMemo(() => {
    if (!enabled) return [];
    const allowed = new Map([...rows, ...extras].map((r) => [r.key, r]));
    const aliases = new Map(
      entries.map((e) => ["contact/" + e.id, (e.aliases || []).join(" ")]),
    );
    return [...allowed.values()].map(({ key, type, title, text }) => {
      const hints = [aliases.get(key)];
      for (const adjacent of links.get(key)?.keys() || []) {
        const record = allowed.get(adjacent);
        if (record && ["contact", "project"].includes(record.type))
          hints.push(record.title, aliases.get(adjacent));
      }
      return { key, type, title, text, hints: hints.filter(Boolean).join(" ") };
    });
  }, [rows, extras, entries, links, enabled]);

  const [reply, show] = useState(null);
  const [failed, fail] = useState(false);
  const request = useRef(0);
  const engine = useRef(null);
  const [semantic, setSemantic] = useState(null);
  const [state, setState] = useState(null);
  const model = useRef(null);
  useEffect(() => {
    if (!enabled || !neural) return;
    let worker;
    const status = (progress, download = null) =>
      setState({ items, progress, download });
    const reset = setTimeout(() => status(null), 0);
    const failed = () => {
      if (model.current === worker) {
        worker.terminate();
        model.current = null;
        status(-1);
      }
    };
    try {
      worker = new Worker(new URL("./semantic.worker.js", import.meta.url), {
        type: "module",
      });
      model.current = worker;
      worker.onerror = failed;
      worker.onmessage = ({ data }) => {
        if (model.current !== worker) return;
        if (data.error) failed();
        else if (data.download != null) status(null, data.download);
        else if (data.progress != null) status(data.progress);
        else if (data.id === request.current)
          setSemantic({ items, id: data.id, hits: data.hits });
      };
      worker.postMessage({ items, cacheScope });
    } catch {
      worker?.terminate();
      model.current = null;
      const timer = setTimeout(() => status(-1), 0);
      return () => {
        clearTimeout(timer);
        clearTimeout(reset);
      };
    }
    return () => {
      clearTimeout(reset);
      model.current = null;
      worker.terminate();
    };
  }, [enabled, neural, items, cacheScope]);

  useEffect(() => {
    if (!enabled) return;
    let worker;
    try {
      worker = new Worker(new URL("./vector.worker.js", import.meta.url), {
        type: "module",
      });
      engine.current = worker;
      worker.onmessage = ({ data }) => {
        if (data.id === request.current) {
          model.current?.postMessage(data);
          show({
            id: data.id,
            items,
            hits: data.hits,
            query: data.query,
            scope: data.scope,
          });
        }
      };
      worker.onerror = () => {
        if (engine.current === worker) fail(true);
      };
      worker.postMessage({ items });
    } catch {
      engine.current = null;
      worker?.terminate();
    }
    return () => {
      engine.current = null;
      worker?.terminate();
    };
  }, [items, enabled]);
  useEffect(() => {
    const id = ++request.current;
    if (!enabled || failed || query.length < 3) return;
    const timer = setTimeout(() => {
      if (!engine.current) {
        fail(true);
        return;
      }
      engine.current.postMessage({ query, id, scope });
    }, 130);
    return () => clearTimeout(timer);
  }, [items, query, failed, scope, enabled, neural, cacheScope]);
  const { progress = null, download = null } =
    neural && state?.items === items ? state : {};
  if (!enabled || query.length < 3) return { hits: [], progress, download };
  if (failed)
    return {
      failed,
      hits: ranked(items, query)
        .filter((r) => inScope(r.type, scope))
        .slice(0, 40)
        .map((r) => ({ key: r.key, reason: "Textová shoda" })),
    };
  const current =
    reply?.items === items && reply.query === query && reply.scope === scope;
  return {
    progress,
    download,
    hits: current ? reply.hits : null,
    deeper:
      neural && current && semantic?.items === items && semantic.id === reply.id
        ? semantic.hits
        : null,
  };
}
