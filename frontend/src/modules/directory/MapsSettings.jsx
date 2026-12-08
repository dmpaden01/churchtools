import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMapsSettings, updateMapsSettings } from './api/mapSettings';

// Shown on the core Settings page (admin only) via the directory manifest's
// settingsSections.
const EMPTY_KEYS = { googleMapsApiKey: '', googleGeocodingApiKey: '' };

// One write-only key input: the saved key is never shown, only whether one
// is set. Typing a value replaces it on Save; "Remove" clears it right away.
function MapsKeyField({ id, label, isSet, unsetPlaceholder, value, onChange, onRemove, disabled }) {
  return (
    <div className="field-group">
      <label htmlFor={id}>{label}</label>
      <div className="settings-key-row">
        <input
          id={id}
          type="text"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={onChange}
          placeholder={isSet ? 'Key set - enter a new key to replace it' : unsetPlaceholder}
          disabled={disabled}
        />
        {isSet && (
          <button type="button" onClick={onRemove} disabled={disabled}>Remove</button>
        )}
      </div>
    </div>
  );
}

// Family Map (Google Maps) settings, plus a summary of how many family
// addresses have been geocoded so far - re-checked every few seconds while a
// geocoding run is in progress.
export default function MapsSettings() {
  const [settings, setSettings] = useState(null);
  const [keys, setKeys] = useState(EMPTY_KEYS);
  const [mapId, setMapId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);

  const apply = (next) => {
    setSettings(next);
    setMapId(next.googleMapId);
    setKeys(EMPTY_KEYS);
  };

  useEffect(() => {
    getMapsSettings().then(apply).catch((err) => setError(err.message));
  }, []);

  const running = Boolean(settings?.geocoding.running);
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => {
      getMapsSettings()
        .then(({ geocoding }) => setSettings((s) => ({ ...s, geocoding })))
        .catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [running]);

  const save = async (values) => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      apply(await updateMapsSettings(values));
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const setKey = (field) => (e) => {
    setKeys((k) => ({ ...k, [field]: e.target.value }));
    setSaved(false);
  };

  const removeKey = (field, label) => {
    if (window.confirm(`Remove the ${label}?`)) save({ [field]: null });
  };

  const geocoding = settings?.geocoding;

  return (
    <section className="form-section">
      <h3>Family Map (Google Maps)</h3>
      <p className="settings-hint">
        Go to Google Cloud Platform (
        <a href="https://console.cloud.google.com" target="_blank" rel="noopener noreferrer">console.cloud.google.com</a>
        ) and generate API keys for Google Maps Platform. Restrict the Maps key to Maps Embed and
        Maps Javascript APIs and set this site&apos;s domain as the website referrer. Geocoding runs on
        the server, so give it a key restricted to the Geocoding API and this server&apos;s IP.
      </p>
      {error && <div className="form-error">{error}</div>}
      {settings && (
        <form onSubmit={(e) => { e.preventDefault(); save({ ...keys, googleMapId: mapId }); }}>
          <MapsKeyField
            id="maps-api-key"
            label="Maps API key"
            isSet={settings.googleMapsApiKeySet}
            unsetPlaceholder="Not set"
            value={keys.googleMapsApiKey}
            onChange={setKey('googleMapsApiKey')}
            onRemove={() => removeKey('googleMapsApiKey', 'Maps API key')}
            disabled={saving}
          />
          <MapsKeyField
            id="geocoding-api-key"
            label="Geocoding API key (optional)"
            isSet={settings.googleGeocodingApiKeySet}
            unsetPlaceholder="Not set - uses the Maps key"
            value={keys.googleGeocodingApiKey}
            onChange={setKey('googleGeocodingApiKey')}
            onRemove={() => removeKey('googleGeocodingApiKey', 'Geocoding API key')}
            disabled={saving}
          />
          <div className="field-group">
            <label htmlFor="map-id">Map ID (optional)</label>
            <input
              id="map-id"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={mapId}
              onChange={(e) => { setMapId(e.target.value); setSaved(false); }}
              placeholder="Not set - uses Google's demo map ID"
              disabled={saving}
            />
          </div>
          <div className="form-actions">
            <button type="submit" className="primary-btn" disabled={saving}>
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
          {saved && <p className="family-search-status">Saved.</p>}
        </form>
      )}
      {geocoding && (
        <div className="settings-geocoding">
          <p className="family-search-status">
            {geocoding.located} of {geocoding.withAddress} family addresses located
            {geocoding.pending > 0 && ` - ${geocoding.pending} still to go${geocoding.running ? ' (working...)' : ''}`}.
          </p>
          {geocoding.lastError && (
            <div className="form-error">Last geocoding error: {geocoding.lastError}</div>
          )}
          {geocoding.notFound.length > 0 && (
            <>
              <p className="settings-hint">Google couldn&apos;t find these addresses - check them for typos:</p>
              <ul className="settings-geocoding-missing">
                {geocoding.notFound.map((f) => (
                  <li key={f._id}><Link to={`/directory/families/${f._id}`}>{f.familyName}</Link> - {f.address}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
