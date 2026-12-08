import { useEffect, useState } from 'react';
import PhotoDropzone from './components/PhotoDropzone';
import {
  logoUrl, hasCustomLogo, uploadLogo, resetLogo, getChurchName, updateChurchName, updateSiteName,
} from './api/settings';
import { setSiteName, useSiteName } from './utils/siteName';
import modules from '../modules';
import { applyDynamicFavicon } from './utils/applyFavicon';
import './SettingsPage.css';

// Admin-only: site-wide settings, stored in MongoDB. Uploading a logo also
// auto-generates and stores a 50x50 favicon derived from it, served via
// /api/settings/favicon. Each module can add its own sections below the
// core ones via its manifest's settingsSections.
// The church's name - the title on every page (except the wall, which has
// its own title setting below).
function SiteNameSettings() {
  const current = useSiteName();
  const [value, setValue] = useState(null); // null = not edited yet
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);

  const shown = value ?? current ?? '';

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      setSiteName(await updateSiteName(shown));
      setValue(null);
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="form-section">
      <h3>Church Name</h3>
      <p className="settings-hint">
        Shown as the title at the top of every page, including sign-in, with the current
        tool&apos;s name under it. Leave blank to show &quot;Our Church&quot;.
      </p>
      {error && <div className="form-error">{error}</div>}
      {current !== undefined && (
        <form className="field-group" onSubmit={handleSave}>
          <label htmlFor="site-name">Church Name</label>
          <input
            id="site-name"
            type="text"
            value={shown}
            onChange={(e) => { setValue(e.target.value); setSaved(false); }}
            placeholder="Our Church"
            disabled={saving}
          />
          <div className="form-actions">
            <button type="submit" className="primary-btn" disabled={saving}>
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
          {saved && <p className="family-search-status">Saved.</p>}
        </form>
      )}
    </section>
  );
}

export default function SettingsPage() {
  const [hasCustom, setHasCustom] = useState(null); // null = still checking
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [cacheBust, setCacheBust] = useState(0);

  // null = still loading; '' means unset (the wall display falls back to
  // "Church Directory" - see WallPage.jsx). Doesn't affect the main site.
  const [churchName, setChurchName] = useState(null);
  const [churchNameSaving, setChurchNameSaving] = useState(false);
  const [churchNameError, setChurchNameError] = useState(null);
  const [churchNameSaved, setChurchNameSaved] = useState(false);

  useEffect(() => {
    hasCustomLogo().then(setHasCustom);
  }, []);

  useEffect(() => {
    getChurchName().then((name) => setChurchName(name || ''));
  }, []);

  const handleChurchNameSave = async (e) => {
    e.preventDefault();
    setChurchNameSaving(true);
    setChurchNameError(null);
    setChurchNameSaved(false);
    try {
      const saved = await updateChurchName(churchName);
      setChurchName(saved || '');
      setChurchNameSaved(true);
    } catch (err) {
      setChurchNameError(err.message);
    } finally {
      setChurchNameSaving(false);
    }
  };

  const handleChange = async (file) => {
    setSaving(true);
    setError(null);
    try {
      await uploadLogo(file);
      await applyDynamicFavicon();
      setHasCustom(true);
      setCacheBust((b) => b + 1);
    } catch (err) {
      setError(err.message);
      setResetKey((k) => k + 1); // discard the dropzone's optimistic preview
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    setSaving(true);
    setError(null);
    try {
      await resetLogo();
      await applyDynamicFavicon();
      setHasCustom(false);
    } catch (err) {
      setError(err.message);
      setResetKey((k) => k + 1);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="settings-page">
      <h2>Settings</h2>
      <SiteNameSettings />
      <section className="form-section">
        <h3>Site Logo</h3>
        <p className="settings-hint">
          Drag and drop a .jpg or .png to replace it, or remove it to use the default. A 50x50
          favicon is generated from it automatically (scaled to fit without stretching) and used
          for the browser tab icon everywhere, including on the sign-in page.
        </p>
        {error && <div className="form-error">{error}</div>}
        {hasCustom !== null && (
          <PhotoDropzone
            key={resetKey}
            label="Logo"
            existingUrl={hasCustom ? `${logoUrl()}?v=${cacheBust}` : null}
            aspectRatio="auto"
            onChange={handleChange}
            onRemove={handleRemove}
          />
        )}
        {saving && <p className="family-search-status">Saving...</p>}
      </section>

      <section className="form-section">
        <h3>Wall Title/Header</h3>
        <p className="settings-hint">
          Shown at the top of the wall display (/wall) in place of the default &quot;Church
          Directory&quot; title. Leave blank to use the default. Only used on the wall - the rest of
          the site uses Church Name above.
        </p>
        {churchNameError && <div className="form-error">{churchNameError}</div>}
        {churchName !== null && (
          <form className="field-group" onSubmit={handleChurchNameSave}>
            <label htmlFor="church-name">Wall Title/Header</label>
            <input
              id="church-name"
              type="text"
              value={churchName}
              onChange={(e) => {
                setChurchName(e.target.value);
                setChurchNameSaved(false);
              }}
              placeholder="Church Directory"
              disabled={churchNameSaving}
            />
            <div className="form-actions">
              <button type="submit" className="primary-btn" disabled={churchNameSaving}>
                {churchNameSaving ? 'Saving...' : 'Save'}
              </button>
            </div>
            {churchNameSaved && <p className="family-search-status">Saved.</p>}
          </form>
        )}
      </section>

      {modules.flatMap((mod) => (mod.settingsSections || []).map((Section, i) => (
        <Section key={`${mod.id}-${i}`} />
      )))}
    </div>
  );
}
