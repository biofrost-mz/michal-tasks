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
  useEffect(() => { latest.current = { refreshSilently, onMissing }; });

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

  // Úkol může být novější než zobrazená data: stáhnout a teprve po jejich vykreslení to vzdát.
  const [checked, setChecked] = useState(null); // { id, ok }
  const found = !!wanted && loaded && tasks.some((t) => t.id === wanted);
  const missing = !found && !!wanted && checked?.id === wanted;
  useEffect(() => {
    if (!wanted || !loaded || found || missing) return undefined;
    let live = true;
    latest.current.refreshSilently().then((ok) => { if (live) setChecked({ id: wanted, ok }); });
    return () => { live = false; };
  }, [wanted, loaded, found, missing]);
  useEffect(() => {
    if (!found && !missing) return undefined;
    let live = true;
    Promise.resolve().then(() => {
      if (!live) return;
      setWanted(null);
      setChecked(null);
      cleanAddress();
      if (found) setTaskDetail(wanted);
      else latest.current.onMissing(checked.ok);
    });
    return () => { live = false; };
  }, [found, missing, wanted, checked, setTaskDetail]);
}
