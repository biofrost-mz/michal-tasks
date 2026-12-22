// Zavření okna tažením dolů na telefonu. Posouvání obsahu má vždycky přednost.
import { useEffect, useRef } from "react";

const SLOP = 8;

export function dragIntent({ dx, dy, scrollTop }) {
  if (scrollTop > 0) return "ignore";
  if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return "wait";
  return dy > 0 && dy > Math.abs(dx) * 1.2 ? "drag" : "ignore";
}

/** speed je v bodech za milisekundu. */
export function shouldClose({ dy, height, speed }) {
  return dy > Math.min(140, height * 0.3) || (dy > 40 && speed > 0.6);
}

// Kolik je odposouváno mezi místem doteku a oknem.
function scrolledAbove(target, root) {
  for (let el = target; el && el !== root; el = el.parentElement) if (el.scrollTop > 0) return el.scrollTop;
  return 0;
}
const OWN_TOUCH = 'input[type="range"], textarea, select, [contenteditable="true"], [data-no-drag], .zt-options';

/** onClose zavře okno; když zůstane otevřené (rozepsaný text), vrátí se na místo. */
export function useSheetDrag(node, active, onClose) {
  const latest = useRef(onClose);
  useEffect(() => { latest.current = onClose; });
  useEffect(() => {
    if (!node || !active) return undefined;
    const overlay = node.previousElementSibling?.classList.contains("zt-overlay") ? node.previousElementSibling : null;
    const quick = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    let touch = null;
    let timer;
    const place = (dy, animate) => {
      const transition = animate && !quick ? "180ms ease-out" : "";
      node.style.transition = transition && `transform ${transition}`;
      node.style.transform = dy ? `translateY(${dy}px)` : "";
      if (!overlay) return;
      overlay.style.transition = transition && `opacity ${transition}`;
      overlay.style.opacity = dy ? String(Math.max(0, 1 - dy / node.offsetHeight)) : "";
    };
    const start = (e) => {
      if (touch?.dragging) { touch = null; place(0, true); return; }
      touch = null;
      if (e.touches.length !== 1) return;
      const heading = e.target.closest(".zt-heading");
      const typing = parseFloat(node.style.getPropertyValue("--zw-keyboard")) > 0;
      if (!heading && (typing || e.target.closest(OWN_TOUCH))) return;
      const { clientX: x, clientY: y } = e.touches[0];
      touch = { x, y, target: e.target, dragging: false, last: y, at: e.timeStamp, speed: 0 };
    };
    const move = (e) => {
      if (!touch) return;
      const { clientX, clientY } = e.touches[0];
      const dx = clientX - touch.x;
      const dy = clientY - touch.y;
      if (!touch.dragging) {
        const intent = dragIntent({ dx, dy, scrollTop: scrolledAbove(touch.target, node) });
        if (intent === "ignore") { touch = null; return; }
        // Safari rozhoduje o posouvání hned při prvním pohybu, proto ho zastavíme už tady.
        if (dy > 0 && dy > Math.abs(dx) && e.cancelable) e.preventDefault();
        if (intent === "wait") return;
        touch.dragging = true;
        touch.y = clientY;
      }
      if (e.cancelable) e.preventDefault();
      const time = Math.max(1, e.timeStamp - touch.at);
      touch.speed = (clientY - touch.last) / time;
      touch.last = clientY;
      touch.at = e.timeStamp;
      place(Math.max(0, clientY - touch.y), false);
    };
    const end = (e) => {
      if (!touch) return;
      const { dragging, speed, last, y, at } = touch;
      touch = null;
      if (!dragging) return;
      const dy = last - y;
      const height = node.offsetHeight;
      const rested = e.timeStamp - at > 100;
      if (e.type === "touchcancel" || !shouldClose({ dy, height, speed: rested ? 0 : speed })) { place(0, true); return; }
      place(height + 60, true);
      timer = setTimeout(() => {
        latest.current();
        timer = setTimeout(() => { if (node.isConnected) place(0, true); }, 30);
      }, quick ? 0 : 170);
    };
    node.addEventListener("touchstart", start, { passive: true });
    node.addEventListener("touchmove", move, { passive: false });
    node.addEventListener("touchend", end);
    node.addEventListener("touchcancel", end);
    return () => {
      clearTimeout(timer);
      node.removeEventListener("touchstart", start);
      node.removeEventListener("touchmove", move);
      node.removeEventListener("touchend", end);
      node.removeEventListener("touchcancel", end);
    };
  }, [node, active]);
}
