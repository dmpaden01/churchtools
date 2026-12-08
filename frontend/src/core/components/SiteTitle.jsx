import SiteLogo from './SiteLogo';
import { useSiteName } from '../utils/siteName';
import './SiteTitle.css';

const FALLBACK_NAME = 'Our Church';

// Subtitle where no one tool is open: the landing page, and sign-in outside
// the legacy directory hostname.
export const LANDING_SUBTITLE = 'Member Tools';

// Page title used everywhere but the wall: logo, the church's name, and the
// current tool's name in smaller type under it (when there is one).
export default function SiteTitle({ tool, compact = false }) {
  const siteName = useSiteName();
  // Blank until loaded, so the fallback name never flashes up first.
  const name = siteName === undefined ? ' ' : (siteName ?? FALLBACK_NAME);

  return (
    <h1 className={`site-title${compact ? ' site-title--compact' : ''}`}>
      <SiteLogo className="site-title-logo" />
      <span className="site-title-text">
        <span className="site-title-name">{name}</span>
        {tool && <span className="site-title-tool">{tool}</span>}
      </span>
    </h1>
  );
}
