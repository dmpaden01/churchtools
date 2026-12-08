import { Navigate, Route } from 'react-router-dom';
import DirectoryLayout from './DirectoryLayout';
import { DirectoryStateProvider } from './DirectoryState';
import FamilySearchRoute from './routes/FamilySearchRoute';
import FamilyViewRoute from './routes/FamilyViewRoute';
import FamilyFormRoute from './routes/FamilyFormRoute';
import ImportRoute from './routes/ImportRoute';
import ImportFormRoute from './routes/ImportFormRoute';
import DatesPage from './DatesPage';
import FamilyMapPage from './FamilyMapPage';
import WallPage from './WallPage';
import MapsSettings from './MapsSettings';

const familiesActive = (pathname) => pathname === '/directory'
  || pathname.startsWith('/directory/families')
  || pathname.startsWith('/directory/import');

// Church Directory module manifest - see modules/index.js for the fields.
// oxlint-disable-next-line react/only-export-components -- a manifest, not a component
export default {
  id: 'directory',
  name: 'Church Directory',
  shortName: 'Directory',
  path: '/directory',
  // Every signed-in user can use the directory (until per-tool permissions).
  canAccess: () => true,

  tabs: [
    { label: 'Families', to: '/directory', isActive: familiesActive },
    { label: 'Dates', to: '/directory/dates' },
    { label: 'Map', to: '/directory/map' },
  ],

  Provider: DirectoryStateProvider,

  routes: (
    <Route path="directory" element={<DirectoryLayout />}>
      <Route index element={<FamilySearchRoute />} />
      <Route path="families/new" element={<FamilyFormRoute />} />
      <Route path="families/:id" element={<FamilyViewRoute />} />
      <Route path="families/:id/edit" element={<FamilyFormRoute />} />
      <Route path="dates" element={<DatesPage />} />
      <Route path="map" element={<FamilyMapPage />} />
      <Route path="import" element={<ImportRoute />} />
      <Route path="import/:draftKey" element={<ImportFormRoute />} />
      <Route path="*" element={<Navigate to="/directory" replace />} />
    </Route>
  ),

  // Public, key-gated kiosk display - fills the whole window with no
  // header/nav/footer chrome and skips the normal cookie-auth flow entirely.
  // Its URL (/wall?key=...) must not change: it's on an unattended screen.
  publicRoutes: <Route path="wall" element={<WallPage />} />,

  // Pre-module paths (old bookmarks, links in emails) that now live under
  // /directory - redirected with the rest of the path and query kept.
  legacyPaths: ['families/*', 'dates', 'map', 'import/*'],

  settingsSections: [MapsSettings],
};
