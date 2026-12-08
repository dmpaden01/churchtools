// Every tool the app serves, in landing-page order. Each manifest provides:
// - id, name: name is the page title on the tool's pages
// - shortName (optional): its row on the landing page (default: name)
// - path: where the tool lives (e.g. /directory)
// - canAccess(user): whether this user gets the tool at all
// - tabs: [{ label, to, isActive?(pathname), canSee?(user) }] for the nav bar on its pages
// - Provider (optional): wraps the signed-in app, for state that outlives
//   any one route
// - routes: a <Route> tree mounted under the signed-in layout
// - publicRoutes (optional): <Route>s outside sign-in
// - legacyPaths (optional): old top-level paths redirected under `path`
// - settingsSections (optional): components added to the Settings page
import directory from './directory';
import songs from './songs';

export default [directory, songs];
