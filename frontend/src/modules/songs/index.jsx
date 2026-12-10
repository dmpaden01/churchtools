import { Navigate, Route } from 'react-router-dom';
import SongsLayout from './SongsLayout';
import SongListPage from './SongListPage';
import SongPage from './SongPage';
import SongEditPage from './SongEditPage';
import SongNewPage from './SongNewPage';
import ListsPage from './ListsPage';
import ListPage from './ListPage';
import SetupPage from './SetupPage';
import StatsPage from './StatsPage';

const SONG_PERMISSIONS = ['songs.slides', 'songs.leader', 'songs.admin'];

// Songs module manifest - see modules/index.js for the fields.
// oxlint-disable-next-line react/only-export-components -- a manifest, not a component
export default {
  id: 'songs',
  name: 'Songs',
  canAccess: (user) => SONG_PERMISSIONS.some((p) => user.can.includes(p)),

  path: '/songs',
  tabs: [
    { label: 'Lists', to: '/songs/lists', isActive: (p) => p.startsWith('/songs/lists') },
    { label: 'Songs', to: '/songs', isActive: (p) => p.startsWith('/songs') && !p.startsWith('/songs/lists') && p !== '/songs/setup' && p !== '/songs/stats' },
    { label: 'Stats', to: '/songs/stats' },
    { label: 'Setup', to: '/songs/setup', canSee: (user) => user.can.includes('songs.admin') },
  ],

  routes: (
    <Route path="songs" element={<SongsLayout />}>
      <Route index element={<SongListPage />} />
      <Route path="new" element={<SongNewPage />} />
      <Route path="lists" element={<ListsPage />} />
      <Route path="lists/:id" element={<ListPage />} />
      <Route path="setup" element={<SetupPage />} />
      <Route path="stats" element={<StatsPage />} />
      <Route path=":id" element={<SongPage />} />
      <Route path=":id/edit" element={<SongEditPage />} />
      <Route path="*" element={<Navigate to="/songs" replace />} />
    </Route>
  ),
};
