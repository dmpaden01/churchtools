import { useState } from 'react';
import { Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import SiteTitle, { LANDING_SUBTITLE } from './components/SiteTitle';
import { logout } from './api/auth';
import modules from '../modules';
import './AppLayout.css';

const inModule = (mod, pathname) => pathname === mod.path || pathname.startsWith(`${mod.path}/`);

// Header/nav chrome shared by every signed-in screen. The nav shows the
// current tool's tabs followed by the core Users/Settings/Account tabs; on a
// core page it keeps showing the tool the user came from (or the only one
// they have), so stepping into Account doesn't lose their place.
export default function AppLayout() {
  const { user, onLoggedOut } = useOutletContext();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Global admin: Users and Settings, and everything in every tool.
  const isAdmin = user.can.includes('admin');

  const available = modules.filter((mod) => mod.canAccess(user));
  const current = available.find((mod) => inModule(mod, pathname));

  // Remember the last tool visited (adjusting state during render, so the
  // nav never flashes the wrong tabs).
  const [lastModuleId, setLastModuleId] = useState(current?.id ?? null);
  if (current && current.id !== lastModuleId) setLastModuleId(current.id);

  // The landing page ("/") belongs to no tool: core tabs only.
  const navModule = pathname === '/' ? null : current
    ?? available.find((mod) => mod.id === lastModuleId)
    ?? (available.length === 1 ? available[0] : null);

  const handleLogout = async () => {
    await logout();
    onLoggedOut();
  };

  const tabs = [
    ...(navModule?.tabs ?? []).filter((tab) => !tab.canSee || tab.canSee(user)),
    ...(isAdmin ? [{ label: 'Users', to: '/users' }, { label: 'Settings', to: '/settings' }] : []),
    { label: 'Account', to: '/account' },
  ];

  // Module providers wrap the whole signed-in area so their state survives
  // moving between that module's pages and the core ones.
  let content = <Outlet context={{ user, isAdmin, onLoggedOut }} />;
  for (const mod of modules) {
    if (mod.Provider) content = <mod.Provider>{content}</mod.Provider>;
  }

  // Back to the list of tools - only for users with more than one (with just
  // one, "/" goes straight to it and the tool's own tabs cover the rest).
  const showHome = pathname !== '/' && available.length > 1;

  const actions = (
    <div className="admin-actions">
      {showHome && (
        <button
          type="button"
          className="admin-action-btn admin-home-btn"
          onClick={() => navigate('/')}
          title="All tools"
          aria-label="All tools"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 10.5 12 3l9 7.5" />
            <path d="M5 9.5V21h5v-6h4v6h5V9.5" />
          </svg>
        </button>
      )}
      <button type="button" className="admin-action-btn" onClick={handleLogout}>
        Sign Out
      </button>
    </div>
  );

  return (
    <div className="admin-page">
      <header className="admin-header">
        <SiteTitle tool={navModule ? (navModule.shortName ?? navModule.name) : LANDING_SUBTITLE} />
        {actions}
      </header>

      <nav className="admin-nav">
        <div className="admin-nav-tabs">
          {tabs.map((tab) => {
            const active = tab.isActive ? tab.isActive(pathname) : pathname === tab.to;
            return (
              <button
                key={tab.to}
                type="button"
                className={active ? 'active' : ''}
                onClick={() => navigate(tab.to)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        {actions}
      </nav>

      {content}
    </div>
  );
}
