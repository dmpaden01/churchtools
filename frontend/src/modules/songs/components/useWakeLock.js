import { useEffect, useState } from 'react';

const KEY = 'songs.keepScreenOn';
export const wakeLockSupported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;

// "Keep screen on": asks the phone not to dim/lock while the page is open
// (Screen Wake Lock API). The phone drops the lock whenever the page is
// hidden, so it's taken again on return. The choice is remembered per device.
export default function useWakeLock() {
  const [on, setOn] = useState(() => {
    try { return localStorage.getItem(KEY) === 'true'; } catch { return false; }
  });

  useEffect(() => {
    if (!on || !wakeLockSupported) return undefined;
    let lock = null;
    let active = true;
    const acquire = async () => {
      try {
        const next = await navigator.wakeLock.request('screen');
        if (active) lock = next; else next.release();
      } catch { /* e.g. battery saver - nothing to do */ }
    };
    const onVisible = () => { if (document.visibilityState === 'visible') acquire(); };
    acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
      lock?.release().catch(() => {});
    };
  }, [on]);

  const set = (value) => {
    setOn(value);
    try { localStorage.setItem(KEY, String(value)); } catch { /* not remembered */ }
  };
  return [on, set];
}
