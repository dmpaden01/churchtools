import { useEffect, useSyncExternalStore } from 'react';
import { getSiteName } from '../api/settings';

// The church's name (Settings > Church Name), shared by every title on the
// page so a save in Settings shows up in the header straight away.
// undefined = not loaded yet, null = unset.
let siteName;
let loading = null;
const listeners = new Set();

export function setSiteName(value) {
  siteName = value || null;
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSiteName() {
  useEffect(() => {
    if (!loading) loading = getSiteName().then(setSiteName, () => setSiteName(null));
  }, []);
  return useSyncExternalStore(subscribe, () => siteName);
}
