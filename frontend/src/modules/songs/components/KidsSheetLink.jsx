import { useState } from 'react';
import { remakeKidsSheet } from '../api/google';

// On a published list: the kids' sheet made from it (or why it wasn't),
// with a retry for leaders.
export default function KidsSheetLink({ list, onUpdated }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const sheet = list.kidsSheet;
  if (!sheet && !(list.kidsSheetEligible && list.canEdit)) return null;
  const retry = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await remakeKidsSheet(list._id);
      onUpdated?.(result.list);
    } catch (err) {
      setError(err.message);
      if (err.data?.list) onUpdated?.(err.data.list);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="kids-sheet-link">
      {!sheet && (
        <>
          <button type="button" className="secondary-btn" disabled={busy} onClick={retry}>{busy ? 'Making…' : 'Make kids\' sheet'}</button>
          {error && <span className="kids-sheet-error">{error}</span>}
        </>
      )}
      {sheet?.url && (
        <a href={sheet.url} target="_blank" rel="noreferrer" className="secondary-btn">Kids&apos; sheet ↗</a>
      )}
      {sheet && (sheet.error || error) && (
        <span className="kids-sheet-error">
          {error || `The kids' sheet couldn't be ${sheet.url ? 'updated' : 'made'}: ${sheet.error}`}
          {list.canEdit && (
            <> <button type="button" className="link-btn" disabled={busy} onClick={retry}>{busy ? 'Trying…' : 'Try again'}</button></>
          )}
        </span>
      )}
    </div>
  );
}
