// Must load before anything pulls in pdfjs (via routes/families.js) - it
// stubs the browser DOM classes pdfjs expects at import time.
import './utils/domPolyfill.js';
import { requireAuth, requirePermission } from '../../core/middleware/auth.js';
import familiesRouter from './routes/families.js';
import mapRouter from './routes/map.js';
import mapSettingsRouter from './routes/mapSettings.js';
import wallRouter from './routes/wall.js';
import { startGeocodeSchedule } from './utils/geocoder.js';

// Church Directory: families, dates, the family map and the wall display.
export default {
  id: 'directory',
  name: 'Directory',

  // Global admins have these too (see core/permissions.js).
  permissions: [
    {
      key: 'directory.view',
      label: 'View',
      description: 'Search and view families, plus the Dates and Map pages.',
      default: true,
    },
    {
      key: 'directory.admin',
      label: 'Admin',
      description: 'Add, edit, delete and import families, review flagged families, and see birth and anniversary years.',
      implies: ['directory.view'],
    },
  ],

  // API paths predate the module layout and are kept as-is so existing
  // clients (notably the unattended /wall kiosk) keep working.
  registerRoutes(app) {
    // Read access (search/view/photos) needs directory.view; write routes
    // (create/update/delete/import) require directory.admin themselves.
    app.use('/api/families', requireAuth, requirePermission('directory.view'), familiesRouter);
    // Family Map data/config (see utils/geocoder.js).
    app.use('/api/map', requireAuth, requirePermission('directory.view'), mapRouter);
    // Family Map settings (/api/settings/maps) - global admins only, like the
    // rest of Settings; the routes self-protect.
    app.use('/api/settings', mapSettingsRouter);
    // Public read-only wall kiosk display - gated by a shared key (see
    // core/middleware/auth.js requireWallKey) instead of a signed-in user.
    app.use('/api/wall', wallRouter);
  },

  // Runs once MongoDB is connected.
  onDatabaseReady() {
    startGeocodeSchedule();
  },
};
