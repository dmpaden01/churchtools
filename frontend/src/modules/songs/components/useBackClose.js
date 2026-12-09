import { useEffect, useRef } from 'react';

// Lets the browser/phone Back button close a pop-up (song search, song
// preview) instead of leaving the page - which would lose unsaved list
// edits. Each open pop-up adds a history entry; Back closes only the
// topmost one. Pop-ups closed from a button remove their entries (several
// closing at once are removed together), without closing anything else.
const stack = []; // open pop-ups, innermost last: { close }
let ignorePops = 0;
let pendingBacks = 0;

window.addEventListener('popstate', () => {
  if (ignorePops > 0) {
    ignorePops--;
    return;
  }
  const top = stack.pop();
  if (top) {
    top.poppedByBack = true;
    top.close();
  }
});

function dropEntries() {
  if (!pendingBacks) return;
  const n = pendingBacks;
  pendingBacks = 0;
  ignorePops++;
  window.history.go(-n);
}

export default function useBackClose(open, close) {
  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; });

  useEffect(() => {
    if (!open) return undefined;
    const entry = { close: () => closeRef.current(), poppedByBack: false };
    stack.push(entry);
    window.history.pushState({ ...window.history.state, overlay: stack.length }, '');
    return () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
      if (!entry.poppedByBack) {
        pendingBacks++;
        setTimeout(dropEntries, 0);
      }
    };
  }, [open]);
}
