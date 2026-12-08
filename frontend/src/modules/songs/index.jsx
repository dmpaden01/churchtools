import { Navigate, Route } from 'react-router-dom';
import SongsLayout from './SongsLayout';
import SongListPage from './SongListPage';
import SongPage from './SongPage';
import SongEditPage from './SongEditPage';
import SongNewPage from './SongNewPage';

const SONG_PERMISSIONS = ['songs.slides', 'songs.leader', 'songs.admin'];

// Songs module manifest - see modules/index.js for the fields.
// oxlint-disable-next-line react/only-export-components -- a manifest, not a component
export default {
  id: 'songs',
  name: 'Songs',
  path: '/songs',
  canAccess: (user) => SONG_PERMISSIONS.some((p) => user.can.includes(p)),

  tabs: [
    { label: 'Songs', to: '/songs', isActive: (p) => p.startsWith('/songs') && p !== '/songs/new' },
    { label: 'Add Song', to: '/songs/new', canSee: (user) => user.can.includes('songs.admin') },
  ],

  routes: (
    <Route path="songs" element={<SongsLayout />}>
      <Route index element={<SongListPage />} />
      <Route path="new" element={<SongNewPage />} />
      <Route path=":id" element={<SongPage />} />
      <Route path=":id/edit" element={<SongEditPage />} />
      <Route path="*" element={<Navigate to="/songs" replace />} />
    </Route>
  ),
};
