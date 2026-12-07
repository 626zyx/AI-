/* Live progress must not replace a scrollbar while it is being dragged. */
export function mountTaskListRefresh({ active, refresh, subscribe, doc = document, win = doc.defaultView }) {
  let pending = false, pointerHeld = false, scrolling = false, scrollTimer, releaseTimer;
  const tableScrollers = () => [...doc.querySelectorAll('.tl-task-table .table-wrap')];
  const inTable = target => target?.closest?.('.tl-task-table .table-wrap');
  const busy = () => pointerHeld || scrolling || doc.querySelector('.overlay.open, .dd-menu:not([hidden])');

  function flush() {
    if (!pending) return;
    if (!active()) { pending = false; return; }
    if (busy()) return;
    pending = false;
    const positions = tableScrollers().map(el => ({ left: el.scrollLeft, top: el.scrollTop }));
    refresh();
    tableScrollers().forEach((el, index) => {
      const position = positions[index];
      if (position) { el.scrollLeft = position.left; el.scrollTop = position.top; }
    });
  }

  const unsubscribe = subscribe(() => {
    if (!active()) return;
    pending = true;
    flush();
  });
  const press = event => { if (active() && inTable(event.target)) pointerHeld = true; };
  const release = () => {
    if (!pointerHeld) return;
    pointerHeld = false;
    // Let the ensuing click finish before replacing its target element.
    win.clearTimeout(releaseTimer);
    releaseTimer = win.setTimeout(flush, 0);
  };
  const afterClick = () => queueMicrotask(flush);
  const scroll = event => {
    if (!active() || !inTable(event.target)) return;
    scrolling = true;
    win.clearTimeout(scrollTimer);
    scrollTimer = win.setTimeout(() => { scrolling = false; flush(); }, 120);
  };
  doc.addEventListener('pointerdown', press, true);
  doc.addEventListener('mousedown', press, true);
  doc.addEventListener('scroll', scroll, true);
  doc.addEventListener('click', afterClick);
  win.addEventListener('pointerup', release, true);
  win.addEventListener('mouseup', release, true);
  win.addEventListener('pointercancel', release, true);
  win.addEventListener('blur', release);
  return () => {
    unsubscribe();
    pending = false;
    win.clearTimeout(scrollTimer);
    win.clearTimeout(releaseTimer);
    doc.removeEventListener('pointerdown', press, true);
    doc.removeEventListener('mousedown', press, true);
    doc.removeEventListener('scroll', scroll, true);
    doc.removeEventListener('click', afterClick);
    win.removeEventListener('pointerup', release, true);
    win.removeEventListener('mouseup', release, true);
    win.removeEventListener('pointercancel', release, true);
    win.removeEventListener('blur', release);
  };
}
