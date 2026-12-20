export function begin(e, move) {
  if (
    e.button !== 0 ||
    !e.isPrimary ||
    e.target.closest(".pj-pick, .pj-meta-action") ||
    (e.pointerType !== "mouse" && !e.target.closest(".pj-grip"))
  )
    return;
  const item = e.currentTarget,
    board = item.closest(".pj-lanes"),
    rect = item.getBoundingClientRect();
  let ghost,
    frame,
    target,
    before,
    x = e.clientX,
    y = e.clientY;
  const clear = () => {
    target?.classList.remove("over");
    before?.classList.remove("insert");
  };
  function track() {
    const box = board.getBoundingClientRect();
    if (x < box.left + 36) board.scrollLeft -= 9;
    else if (x > box.right - 36) board.scrollLeft += 9;
    if (y < 60) window.scrollBy(0, -10);
    else if (y > innerHeight - 60) window.scrollBy(0, 10);
    locate();
    frame = requestAnimationFrame(track);
  }
  function locate() {
    clear();
    target = document.elementFromPoint(x, y)?.closest(".pj-lane");
    before =
      target &&
      [...target.querySelectorAll(".pj-tile")].find((t) => {
        const r = t.getBoundingClientRect();
        return (
          t !== item &&
          y + rect.top + rect.height / 2 - e.clientY <= r.top + r.height / 2 - 1
        );
      });
    target?.classList.add("over");
    before?.classList.add("insert");
  }
  function drag(ev) {
    if (ev.pointerId !== e.pointerId) return;
    x = ev.clientX;
    y = ev.clientY;
    if (!ghost) {
      if (Math.hypot(x - e.clientX, y - e.clientY) < 6) return;
      ghost = item.cloneNode(true);
      ghost.classList.add("ghost");
      ghost.inert = true;
      ghost.style.width = rect.width + "px";
      board.closest(".pj-root").append(ghost);
      item.classList.add("moving");
      track();
    }
    ghost.style.left = x - e.clientX + rect.left + "px";
    ghost.style.top = y - e.clientY + rect.top + "px";
  }
  function stop(ev) {
    if (ev.pointerId != null && ev.pointerId !== e.pointerId) return;
    if (ev.type === "keydown" && ev.key !== "Escape") return;
    for (const type of end) window.removeEventListener(type, stop);
    window.removeEventListener("pointermove", drag);
    if (!ghost) return;
    const block = (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("click", block, true);
    setTimeout(() => window.removeEventListener("click", block, true), 50);
    cancelAnimationFrame(frame);
    if (ev.type === "pointerup") {
      x = ev.clientX;
      y = ev.clientY;
      locate();
    }
    clear();
    ghost.remove();
    ghost = null;
    item.classList.remove("moving");
    if (ev.type === "pointerup" && target)
      move(target.dataset.lane, before?.dataset.id);
  }
  const end = ["pointerup", "pointercancel", "keydown", "blur", "hashchange"];
  for (const type of end) window.addEventListener(type, stop);
  window.addEventListener("pointermove", drag);
  return () => stop({ type: "cancel" });
}
