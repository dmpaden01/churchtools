import { useEffect, useRef, useState } from 'react';

// Press-and-drag reordering that works with touch, mouse and pen (pointer
// events; the browser's built-in drag-and-drop doesn't work on phones).
// Attach `handleProps(index)` to each item's drag handle and `itemStyle(index)`
// to each item; `listRef` goes on the list element. Calls onMove(from, to)
// when dropped. Dragging near the top/bottom of the screen scrolls.
export default function useDragSort(onMove) {
  const listRef = useRef(null);
  const [drag, setDrag] = useState(null); // { index, target, dy, step }
  const state = useRef(null);
  const onMoveRef = useRef(onMove);
  useEffect(() => { onMoveRef.current = onMove; });

  const update = (clientY) => {
    const s = state.current;
    if (!s) return;
    s.lastY = clientY;
    const dy = clientY + window.scrollY - s.startPageY;
    const center = s.mids[s.index] + dy;
    let target = s.index;
    for (let i = 0; i < s.mids.length; i++) {
      if (i < s.index && center < s.mids[i]) { target = i; break; }
    }
    for (let i = s.mids.length - 1; i > s.index; i--) {
      if (center > s.mids[i]) { target = i; break; }
    }
    setDrag({ index: s.index, target, dy, step: s.step });
  };

  // Keep scrolling while held near an edge.
  useEffect(() => {
    if (!drag) return undefined;
    let frame;
    const tick = () => {
      const s = state.current;
      if (s) {
        const edge = 70;
        const speed = s.lastY < edge ? -(edge - s.lastY) / 4 : s.lastY > window.innerHeight - edge ? (s.lastY - (window.innerHeight - edge)) / 4 : 0;
        if (speed) {
          window.scrollBy(0, speed);
          update(s.lastY);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [Boolean(drag)]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleProps = (index) => ({
    onPointerDown: (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      const items = [...listRef.current.children];
      const rects = items.map((el) => el.getBoundingClientRect());
      const gap = rects.length > 1 ? rects[1].top - rects[0].bottom : 0;
      state.current = {
        index,
        startPageY: e.clientY + window.scrollY,
        lastY: e.clientY,
        mids: rects.map((r) => r.top + window.scrollY + r.height / 2),
        step: rects[index].height + gap,
      };
      setDrag({ index, target: index, dy: 0, step: state.current.step });
    },
    onPointerMove: (e) => {
      if (state.current) update(e.clientY);
    },
    onPointerUp: () => {
      const s = state.current;
      state.current = null;
      setDrag((d) => {
        if (s && d && d.target !== s.index) onMoveRef.current(s.index, d.target);
        return null;
      });
    },
    onPointerCancel: () => {
      state.current = null;
      setDrag(null);
    },
  });

  // The dragged item follows the pointer; the ones it passes slide over.
  const itemStyle = (index) => {
    if (!drag) return undefined;
    if (index === drag.index) return { transform: `translateY(${drag.dy}px)`, zIndex: 2, position: 'relative' };
    if (drag.target > drag.index && index > drag.index && index <= drag.target) return { transform: `translateY(${-drag.step}px)` };
    if (drag.target < drag.index && index >= drag.target && index < drag.index) return { transform: `translateY(${drag.step}px)` };
    return { transform: 'translateY(0)' };
  };

  return { listRef, handleProps, itemStyle, dragging: drag?.index ?? null };
}
