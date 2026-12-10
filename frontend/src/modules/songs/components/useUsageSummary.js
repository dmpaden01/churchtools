import { useEffect, useState } from 'react';
import { getUsageSummary } from '../api/stats';

// { songId: { last, n3, n6, n12, total } }, loaded once per page.
export default function useUsageSummary() {
  const [summary, setSummary] = useState({});
  useEffect(() => {
    getUsageSummary().then(setSummary).catch(() => {});
  }, []);
  return summary;
}
