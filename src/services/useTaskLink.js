import { useEffect, useRef, useState } from "react";
import { taskFromUrl } from "./notificationLink.js";

function cleanAddress() {
  const params = new URLSearchParams(window.location.search);
  if (!params.has("task")) return;
  params.delete("task");
  const q = params.toString();
  window.history.replaceState(window.history.state, "", window.location.pathname + (q ? `?${q}` : "") + window.location.hash);
}

/** Otevře úkol z adresy (?task=) nebo z klepnutí na upozornění, i když ho aplikace ještě nemá načtený. */
export function useTaskLink({ loaded, tasks, refreshSilently, setTaskDetail, onMissing }) {
  const [wanted, setWanted] = useState(() => taskFromUrl(window.location.href, window.location.origin));
  const latest = useRef({});
  useEffect(() => { latest.current = { tasks, refreshSilently, onMissing }; });

  useEffect(() => {
    const onMessage = (event) => {
      if (event.data?.type !== "OPEN_LINK") return;
      const id = taskFromUrl(event.data.url, window.location.origin);
      if (id) setWanted(id);
    };
    const worker = navigator.serviceWorker;
    worker?.addEventListener?.("message", onMessage);
    return () => worker?.removeEventListener?.("message", onMessage);
  }, []);

  const found = !!wanted && loaded && tasks.some((t) => t.id === wanted);
  useEffect(() => {
    if (!wanted || !loaded) return undefined;
    let live = true;
    const settle = (missing) => {
      if (!live) return;
      setWanted(null);
      cleanAddress();
      if (missing) latest.current.onMissing();
      else setTaskDetail(wanted);
    };
    // Úkol může být novější než zobrazená data: stáhnout a teprve pak to vzdát.
    const ready = found ? Promise.resolve() : latest.current.refreshSilently().then(() => new Promise((r) => { setTimeout(r, 0); }));
    ready.then(() => settle(!latest.current.tasks.some((t) => t.id === wanted)));
    return () => { live = false; };
  }, [wanted, loaded, found, setTaskDetail]);
}
