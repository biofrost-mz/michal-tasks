// Bod návratu po skoku z hledání nebo upozornění („← Zpět na Úkoly“).
// Drží se jen v paměti relace; vždy patří jednomu účtu a prostoru (model.returnPointFor).
import { useSyncExternalStore } from "react";
import { makeReturnPoint } from "./model.js";

let point = null;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

export function rememberReturn(input) {
  point = makeReturnPoint(input);
  emit();
}

export function clearReturn() {
  if (!point) return;
  point = null;
  emit();
}

export function useReturnPoint() {
  return useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    () => point,
    () => null,
  );
}
