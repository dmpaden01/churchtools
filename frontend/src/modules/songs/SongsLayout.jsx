import { useEffect, useState } from 'react';
import { Outlet, useOutletContext } from 'react-router-dom';
import { getMeta } from './api/songs';
import './songs.css';

// Parent of every /songs page: loads the field list, allowed keys/notes and
// what this user may do (GET /api/songs/meta) once, for all of them.
export default function SongsLayout() {
  const parent = useOutletContext();
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    getMeta().then(setMeta).catch((err) => setError(err.message));
  }, []);

  if (error) return <div className="form-error">{error}</div>;
  if (!meta) return <p className="family-search-status">Loading...</p>;
  return <Outlet context={{ ...parent, meta }} />;
}
