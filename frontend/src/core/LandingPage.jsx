import { Link } from 'react-router-dom';
import './LandingPage.css';

// "/" for signed-in users: one row per tool they can use.
export default function LandingPage({ modules }) {
  if (modules.length === 0) {
    return <p className="landing-empty">You don&apos;t have access to any tools yet.</p>;
  }
  return (
    <ul className="landing-tools">
      {modules.map((mod) => (
        <li key={mod.id}>
          <Link to={mod.path}>{mod.shortName ?? mod.name}</Link>
        </li>
      ))}
    </ul>
  );
}
