import { Navigate, Route } from 'react-router-dom';
import WorkersOnly from './components/WorkersOnly';
import SongsLayout from './SongsLayout';
import SongListPage from './SongListPage';
import SongPage from './SongPage';
import SongEditPage from './SongEditPage';
import SongNewPage from './SongNewPage';
import ListsPage from './ListsPage';
import ListPage from './ListPage';
import SetupPage from './SetupPage';
import StatsPage from './StatsPage';

const SONG_PERMISSIONS = ['songs.view', 'songs.slides', 'songs.leader', 'songs.admin'];
// Song viewers only search and open songs: no lists or statistics.
const WORKERS = ['songs.slides', 'songs.leader', 'songs.admin'];
const isWorker = (user) => WORKERS.some((p) => user.can.includes(p));

// Songs module manifest - see modules/index.js for the fields.
// oxlint-disable-next-line react/only-export-components -- a manifest, not a component
export default {
  id: 'songs',
  name: 'Songs',
  canAccess: (user) => SONG_PERMISSIONS.some((p) => user.can.includes(p)),

  path: '/songs',
  tabs: [
    { label: 'Songs', to: '/songs', isActive: (p) => p.startsWith('/songs') && !p.startsWith('/songs/lists') && p !== '/songs/setup' && p !== '/songs/stats' },
    { label: 'Lists', to: '/songs/lists', isActive: (p) => p.startsWith('/songs/lists'), canSee: isWorker },
    { label: 'Stats', to: '/songs/stats', canSee: isWorker },
    { label: 'Setup', to: '/songs/setup', canSee: (user) => user.can.includes('songs.admin') },
  ],

  routes: (
    <Route path="songs" element={<SongsLayout />}>
      <Route index element={<SongListPage />} />
      <Route path="new" element={<SongNewPage />} />
      <Route path="lists" element={<WorkersOnly><ListsPage /></WorkersOnly>} />
      <Route path="lists/:id" element={<WorkersOnly><ListPage /></WorkersOnly>} />
      <Route path="setup" element={<SetupPage />} />
      <Route path="stats" element={<WorkersOnly><StatsPage /></WorkersOnly>} />
      <Route path=":id" element={<SongPage />} />
      <Route path=":id/edit" element={<SongEditPage />} />
      <Route path="*" element={<Navigate to="/songs" replace />} />
    </Route>
  ),
};
