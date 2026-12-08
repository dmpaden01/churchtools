import { useContext } from 'react';
import { Outlet, useOutletContext } from 'react-router-dom';
import { DirectoryStateContext } from './directoryStateContext';

// Parent route of every /directory page: hands them the core layout's
// context (user) plus the directory's shared state. Within the directory,
// `isAdmin` means Directory: admin (editing, review, birth years - global
// admins have it too); `isGlobalAdmin` is for things that live on the
// global-admin-only Settings page.
export default function DirectoryLayout() {
  const parent = useOutletContext();
  const state = useContext(DirectoryStateContext);
  return (
    <Outlet
      context={{
        ...parent,
        ...state,
        isAdmin: parent.user.can.includes('directory.admin'),
        isGlobalAdmin: parent.isAdmin,
      }}
    />
  );
}
