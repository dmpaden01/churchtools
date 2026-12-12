import { Navigate, useOutletContext } from 'react-router-dom';

// Pages for the working song roles (lists, statistics); song viewers are
// sent back to the song library.
export default function WorkersOnly({ children }) {
  const { meta } = useOutletContext();
  return meta.canUseLists ? children : <Navigate to="/songs" replace />;
}
