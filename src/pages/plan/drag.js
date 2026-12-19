export function drag(e, t, board, free, open, commit) {
  if (
    e.button !== 0 ||
    !e.isPrimary ||
    (e.pointerType !== "mouse" && !e.target.closest(".handle"))
  )
    return;
  const el = e.currentTarget,
    grid = board.current;
  let ghost,
    over,
    frame,
    x = e.clientX,
    y = e.clientY;
  function tick() {
    if (grid) {
      const r = grid.getBoundingClientRect();
      if (x > r.right - 35) grid.scrollLeft += 10;
      if (x < r.left + 60) grid.scrollLeft -= 10;
    }
    if (y < 60) scrollBy(0, -12);
    if (y > innerHeight - 60) scrollBy(0, 12);
    locate();
    frame = requestAnimationFrame(tick);
  }
  function locate() {
    over?.classList.remove("target");
    over = document.elementFromPoint(x, y)?.closest("[data-day]");
    if (grid && over?.dataset.day)
      over =
        grid.querySelector(
          '[data-p="' + t.p + '"][data-day="' + over.dataset.day + '"]',
        ) || over;
    over?.classList.add("target");
  }
  function move(ev) {
    if (ev.pointerId !== e.pointerId) return;
    x = ev.clientX;
    y = ev.clientY;
    if (!ghost) {
      if (Math.hypot(x - e.clientX, y - e.clientY) < 6) return;
      ghost = el.cloneNode(true);
      ghost.classList.add("ghost");
      el.closest(".zp-ui").append(ghost);
      el.classList.add("faded");
      tick();
    }
    ghost.style.left = x - 64 + "px";
    ghost.style.top = y - 20 + "px";
  }
  function end(ev) {
    if (ev.pointerId != null && ev.pointerId !== e.pointerId) return;
    if (ev.type === "keydown" && ev.key !== "Escape") return;
    window.removeEventListener("pointermove", move);
    events.forEach((name) => window.removeEventListener(name, end));
    if (!ghost) return;
    const block = (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("click", block, true);
    setTimeout(() => window.removeEventListener("click", block, true), 60);
    cancelAnimationFrame(frame);
    if (ev.type === "pointerup") {
      x = ev.clientX;
      y = ev.clientY;
      locate();
    }
    ghost.remove();
    ghost = null;
    el.classList.remove("faded");
    over?.classList.remove("target");
    if (ev.type === "pointerup" && over && over.dataset.day !== t.date) {
      const date = over.dataset.day;
      if (date && (!t.min || (t.due && date > t.due) || free(date) < t.min))
        open({ ...t, date });
      else commit([{ ...t, date }]);
    }
  }
  const events = ["pointerup", "pointercancel", "keydown", "blur"];
  events.forEach((name) => window.addEventListener(name, end));
  window.addEventListener("pointermove", move);
  return () => end({ type: "cancel" });
}
