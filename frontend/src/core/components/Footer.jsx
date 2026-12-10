import { useEffect, useState } from 'react';
import { getVersionInfo } from '../api/settings';
import './Footer.css';

// Shown at the bottom of every page (see App.jsx) - sticks to the bottom of
// the viewport on short pages via the margin-top: auto trick in Footer.css,
// and simply follows the content on pages long enough to scroll.
// undefined: not loaded yet (nothing shown, avoids a flash before the
// request resolves). Once loaded, branch/tag/commit are each null if
// unavailable.
const NOT_LOADED = undefined;

export default function Footer() {
  const [version, setVersion] = useState(NOT_LOADED);

  // A failed request (e.g. the page loaded while the backend was
  // restarting during a deploy) is retried a few times rather than showing
  // a misleading "unversioned"; until it succeeds, nothing is shown.
  useEffect(() => {
    let cancelled = false;
    let timer;
    const load = (attempt) => {
      getVersionInfo()
        .then((info) => { if (!cancelled) setVersion(info); })
        .catch(() => { if (!cancelled && attempt < 5) timer = setTimeout(() => load(attempt + 1), 3000 * attempt); });
    };
    load(1);
    return () => { cancelled = true; clearTimeout(timer); };
  }, []);

  // Prefer the tag (a real release) over the branch name, paired with the
  // short commit hash. "unversioned" only when the server answered but has
  // neither - e.g. the .git bind mount (see docker-compose.yml) is missing
  // because this was deployed from a downloaded source zip rather than an
  // actual git checkout (see backend/utils/gitVersion.js).
  const versionLabel = version && (version.tag || version.branch || 'unversioned');

  return (
    <footer className="app-footer">
      {versionLabel && (
        <p className="app-footer-version">
          {versionLabel}
          {version.commit && ` (${version.commit})`}
        </p>
      )}
      <p>&copy; 2026 Centerville Church of Christ</p>
      <p>All Rights Reserved</p>
    </footer>
  );
}
