import { requireAuth } from '../../core/middleware/auth.js';
import songsRouter from './routes/songs.js';
import listsRouter from './routes/lists.js';
import statsRouter from './routes/stats.js';
import googleRouter from './routes/google.js';

// Songs: the song library (slides, full scores, lyrics, keys) - and later
// song lists, pitch playback and usage statistics.
export default {
  id: 'songs',
  name: 'Songs',

  // Global admins have these too (see core/permissions.js). Not given to
  // new registrations by default.
  permissions: [
    {
      key: 'songs.view',
      label: 'Song viewer',
      description: 'Search the song library and open songs to view their slides and lyrics - e.g. for small groups. No downloads, lists or statistics.',
    },
    {
      key: 'songs.slides',
      label: 'Slides builder',
      description: 'Browse songs, view slides and download slide files and full scores.',
      implies: ['songs.view'],
    },
    {
      key: 'songs.leader',
      label: 'Song leader',
      description: 'Everything a slides builder can do, plus verify song details and edit lyrics, keys, first notes and keywords.',
    },
    {
      key: 'songs.admin',
      label: 'Song admin',
      description: 'Everything a song leader can do, plus add and delete songs, replace files and edit every field.',
      implies: ['songs.leader'],
    },
  ],

  registerRoutes(app) {
    app.use('/api/songs', requireAuth, songsRouter);
    app.use('/api/song-lists', requireAuth, listsRouter);
    app.use('/api/song-stats', requireAuth, statsRouter);
    app.use('/api/google', requireAuth, googleRouter);
  },
};
