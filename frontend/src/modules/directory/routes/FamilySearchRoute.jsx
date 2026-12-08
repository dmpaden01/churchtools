import { useNavigate, useOutletContext } from 'react-router-dom';
import FamilySearch from '../components/FamilySearch';

export default function FamilySearchRoute() {
  const navigate = useNavigate();
  const { isAdmin, refreshToken } = useOutletContext();

  return (
    <FamilySearch
      onSelectFamily={(id) => navigate(`/directory/families/${id}`)}
      onAddNew={() => navigate('/directory/families/new', { state: { canGoBack: true } })}
      onImport={() => navigate('/directory/import')}
      onReviewFamily={(id) => navigate(`/directory/families/${id}`)}
      refreshToken={refreshToken}
      isAdmin={isAdmin}
    />
  );
}
