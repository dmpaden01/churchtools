import { useContext } from 'react';
import { Outlet, useOutletContext } from 'react-router-dom';
import { DirectoryStateContext } from './directoryStateContext';

// Parent route of every /directory page: hands them the core layout's
// context (user, isAdmin) plus the directory's shared state.
export default function DirectoryLayout() {
  const parent = useOutletContext();
  const state = useContext(DirectoryStateContext);
  return <Outlet context={{ ...parent, ...state }} />;
}
