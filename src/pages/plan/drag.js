// move(t, day) přesune na den, place(t, day, beforeId) vloží před úkol v tomtéž nebo jiném dni.
export function drag(e, t, board, move, place) {
  if (
    e.button !== 0 ||
    !e.isPrimary ||
    (e.pointerType !== "mouse" && !e.target.closest(".handle"))
  )
    return;
  const el = e.currentTarget,
    grid = board.current;
  const scroller = el.closest(".workspace-scroll, .main") || window;
  const wide = el.classList.contains("pv-flow-card"),
    box = el.getBoundingClientRect();
  let ghost,
    over,
    row,
    after,
    frame,
    x = e.clientX,
    y = e.clientY;
  function tick() {
    if (grid) {
      const r = grid.getBoundingClientRect();
      if (x > r.right - 35) grid.scrollLeft += 10;
      if (x < r.left + 60) grid.scrollLeft -= 10;
    }
    if (y < 90) scroller.scrollBy(0, -12);
    if (y > innerHeight - 90) scroller.scrollBy(0, 12);
    locate();
    frame = requestAnimationFrame(tick);
  }
  function locate() {
    over?.classList.remove("target");
    row?.classList.remove("drop-before", "drop-after");
    const hit = document.elementFromPoint(x, y);
    over = hit?.closest("[data-day]");
    row = over?.dataset.day && !over.dataset.p ? hit.closest("[data-task-id]:not(.done)") : null;
    if (row === el) row = null;
    if (row) {
      const r = row.getBoundingClientRect();
      after = y > r.top + r.height / 2;
      row.classList.add(after ? "drop-after" : "drop-before");
    }
    if (grid && over?.dataset.day)
      over =
        grid.querySelector(
          '[data-p="' + t.p + '"][data-day="' + over.dataset.day + '"]',
        ) || over;
    over?.classList.add("target");
  }
  function track(ev) {
    if (ev.pointerId !== e.pointerId) return;
    x = ev.clientX;
    y = ev.clientY;
    if (!ghost) {
      if (Math.hypot(x - e.clientX, y - e.clientY) < 6) return;
      ghost = el.cloneNode(true);
      ghost.classList.add("ghost");
      if (wide) ghost.style.width = box.width + "px";
      el.closest(".zp-ui").append(ghost);
      el.classList.add("faded");
      tick();
    }
    // Karta z osy dne zůstává na svém místě pod prstem, jen se posouvá nahoru a dolů.
    ghost.style.left = (wide ? box.left : x - 64) + "px";
    ghost.style.top = (wide ? y - (e.clientY - box.top) : y - 20) + "px";
  }
  function end(ev) {
    if (ev.pointerId != null && ev.pointerId !== e.pointerId) return;
    if (ev.type === "keydown" && ev.key !== "Escape") return;
    window.removeEventListener("pointermove", track);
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
    row?.classList.remove("drop-before", "drop-after");
    if (ev.type !== "pointerup" || !over) return;
    if (row) {
      const day = [...over.querySelectorAll("[data-task-id]:not(.done)")].filter((x) => x !== el);
      place(t, over.dataset.day, (after ? day[day.indexOf(row) + 1] : row)?.dataset.taskId ?? null);
    } else if (over.dataset.day !== t.date) move(t, over.dataset.day);
  }
  const events = ["pointerup", "pointercancel", "keydown", "blur"];
  events.forEach((name) => window.addEventListener(name, end));
  window.addEventListener("pointermove", track);
  return () => end({ type: "cancel" });
}
