import { useMemo, useState } from 'react';
import { DirectoryStateContext } from './directoryStateContext';

// State the directory pages share that has to outlive any one route:
// refreshToken (bumped after a family is saved/deleted so FamilySearch's list
// re-fetches) and the in-progress PDF import batch (parsed client-side and
// never persisted). Mounted by the core AppLayout via the manifest's
// Provider, so an import in progress also survives a trip to the core
// Users/Settings/Account pages.
export function DirectoryStateProvider({ children }) {
  const [refreshToken, setRefreshToken] = useState(0);
  const [parsedFamilies, setParsedFamilies] = useState([]);
  const [totalParsedCount, setTotalParsedCount] = useState(null);
  const [bulkAccepting, setBulkAccepting] = useState(false);

  const value = useMemo(() => ({
    refreshToken,
    bumpRefresh: () => setRefreshToken((t) => t + 1),
    parsedFamilies,
    setParsedFamilies,
    totalParsedCount,
    setTotalParsedCount,
    bulkAccepting,
    setBulkAccepting,
  }), [refreshToken, parsedFamilies, totalParsedCount, bulkAccepting]);

  return <DirectoryStateContext.Provider value={value}>{children}</DirectoryStateContext.Provider>;
}

