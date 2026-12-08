import { useEffect, useState } from 'react';
import {
  BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useOutletContext, useSearchParams,
} from 'react-router-dom';
import LoginPage from './core/LoginPage';
import SetPasswordPage from './core/SetPasswordPage';
import AppLayout from './core/AppLayout';
import LandingPage from './core/LandingPage';
import UsersRoute from './core/routes/UsersRoute';
import SettingsRoute from './core/routes/SettingsRoute';
import AccountRoute from './core/routes/AccountRoute';
import Footer from './core/components/Footer';
import { getCurrentUser } from './core/api/auth';
import { applyDynamicFavicon } from './core/utils/applyFavicon';
import { isLegacyDirectoryHost } from './core/utils/legacyHost';
import modules from './modules';
import './App.css';

function useSetPasswordToken() {
  const [token, setToken] = useState(() => new URLSearchParams(window.location.search).get('setPasswordToken'));
  const clear = () => {
    setToken(null);
    window.history.replaceState({}, '', window.location.pathname);
  };
  return [token, clear];
}

// Gates every route below it on the signed-in session: shows the "set
// password" flow if that token is in the URL, the login form if signed out,
// and otherwise renders whatever route was actually requested via <Outlet/>
// - so a deep link opened while logged out resolves to that same URL once
// signed in, instead of always bouncing to the home page. The Footer lives
// here (rather than in individual pages) since every one of these states
// shows it - only the public module routes like /wall (handled above this,
// in App) don't.
function AuthGate() {
  const [status, setStatus] = useState('loading');
  const [user, setUser] = useState(null);
  const [setPasswordToken, clearSetPasswordToken] = useSetPasswordToken();

  useEffect(() => {
    getCurrentUser()
      .then((current) => {
        if (current) {
          setUser(current);
          setStatus('authenticated');
        } else {
          setStatus('anonymous');
        }
      })
      .catch(() => setStatus('anonymous'));
  }, []);

  const handleLoggedIn = (loggedInUser) => {
    setUser(loggedInUser);
    setStatus('authenticated');
  };

  const handleLoggedOut = () => {
    setUser(null);
    setStatus('anonymous');
  };

  let inner = null;
  if (setPasswordToken) {
    inner = <SetPasswordPage token={setPasswordToken} onDone={clearSetPasswordToken} />;
  } else if (status === 'anonymous') {
    inner = <LoginPage onLoggedIn={handleLoggedIn} />;
  } else if (status === 'authenticated') {
    inner = <Outlet context={{ user, onLoggedOut: handleLoggedOut }} />;
  }

  return (
    <>
      {inner}
      <Footer />
    </>
  );
}

// "/" once signed in: the landing page of tools, except on the legacy
// directory.* hostname, which goes straight to the directory.
function Home() {
  const { user } = useOutletContext();
  const [searchParams] = useSearchParams();

  // Back-compat for admin-notification emails sent before routing switched
  // from ?view=users to a real /users URL (see backend core/utils/mailer.js).
  if (searchParams.get('view') === 'users') return <Navigate to="/users" replace />;
  if (isLegacyDirectoryHost()) return <Navigate to="/directory" replace />;

  return <LandingPage modules={modules.filter((mod) => mod.canAccess(user))} />;
}

// An old top-level path (e.g. /families/123) moved under a module's path:
// keep the rest of the URL as-is.
function LegacyRedirect({ base }) {
  const { pathname, search, hash } = useLocation();
  return <Navigate to={`${base}${pathname}${search}${hash}`} replace />;
}

function App() {
  useEffect(() => {
    applyDynamicFavicon();
  }, []);

  return (
    <BrowserRouter>
      <Routes>
        {modules.map((mod) => mod.publicRoutes)}
        {modules.flatMap((mod) => (mod.legacyPaths || []).map((path) => (
          <Route key={`${mod.id}:${path}`} path={path} element={<LegacyRedirect base={mod.path} />} />
        )))}

        <Route element={<AuthGate />}>
          <Route element={<AppLayout />}>
            <Route index element={<Home />} />
            {modules.map((mod) => mod.routes)}
            <Route path="users" element={<UsersRoute />} />
            <Route path="settings" element={<SettingsRoute />} />
            <Route path="account" element={<AccountRoute />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
