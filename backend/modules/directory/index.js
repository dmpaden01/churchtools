// Must load before anything pulls in pdfjs (via routes/families.js) - it
// stubs the browser DOM classes pdfjs expects at import time.
import './utils/domPolyfill.js';
import { requireAuth } from '../../core/middleware/auth.js';
import familiesRouter from './routes/families.js';
import mapRouter from './routes/map.js';
import mapSettingsRouter from './routes/mapSettings.js';
import wallRouter from './routes/wall.js';
import { startGeocodeSchedule } from './utils/geocoder.js';

// Church Directory: families, dates, the family map and the wall display.
export default {
  id: 'directory',
  name: 'Church Directory',

  // API paths predate the module layout and are kept as-is so existing
  // clients (notably the unattended /wall kiosk) keep working.
  registerRoutes(app) {
    // Read access (search/view/photos) is open to any signed-in user; write
    // routes (create/update/delete/import) enforce admin themselves.
    app.use('/api/families', requireAuth, familiesRouter);
    // Family Map data/config for any signed-in user (see utils/geocoder.js).
    app.use('/api/map', requireAuth, mapRouter);
    // Admin-only Family Map settings (/api/settings/maps); the routes
    // self-protect, as the core settings router next to it does.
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
