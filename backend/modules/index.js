// Every tool the app serves. Each module's manifest provides:
// - id / name
// - registerRoutes(app): mounts its API routers on the Express app
// - onDatabaseReady() (optional): startup work once MongoDB is connected
import directory from './directory/index.js';
import songs from './songs/index.js';

export default [directory, songs];
