import { useState } from 'react';

// Inline editor for one song field, opened from its row on the song page.
// Saving sends just this field; the server marks it verified by you.
export default function FieldEditor({ field, song, meta, firstSlide, onSave, onCancel }) {
  const initial = song[field] ?? '';
  const [value, setValue] = useState(field === 'songNumber' ? (initial === null ? '' : String(initial)) : initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const pitchField = field === 'key' || field === 'firstNote';
  const octaveField = field === 'key' ? 'keyOctave' : 'firstNoteOctave';
  const canOctave = pitchField && meta.editable.includes(octaveField);
  const [octave, setOctave] = useState(song[octaveField] || 'middle');

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave(
        field === 'songNumber' ? (value === '' ? null : Number(value)) : value,
        canOctave ? { [octaveField]: octave } : {},
      );
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  let input;
  if (field === 'key' || field === 'firstNote') {
    const options = field === 'key' ? meta.keys : meta.firstNotes;
    input = (
      <select value={value} onChange={(e) => setValue(e.target.value)} autoFocus>
        <option value="">Not set</option>
        {options.map((o) => (
          <option key={o} value={o}>{field === 'key' ? (o.endsWith('m') ? `${o.slice(0, -1)} minor` : `${o} major`) : o}</option>
        ))}
      </select>
    );
  } else if (field === 'ccliNumber') {
    const pd = value === meta.publicDomain;
    input = (
      <div className="field-editor-ccli">
        <input
          inputMode="numeric"
          value={pd ? '' : value}
          placeholder={pd ? 'Public domain' : 'CCLI song number'}
          disabled={pd}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
        />
        <label className="checkbox-row">
          <input type="checkbox" checked={pd} onChange={(e) => setValue(e.target.checked ? meta.publicDomain : '')} />
          Public domain
        </label>
      </div>
    );
  } else if (field === 'lyrics') {
    input = (
      <textarea className="lyrics-input" rows={Math.min(30, Math.max(10, value.split('\n').length + 2))} value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
    );
  } else if (field === 'copyright') {
    input = <textarea rows={3} value={value} onChange={(e) => setValue(e.target.value)} autoFocus />;
  } else if (field === 'songNumber') {
    input = <input type="number" min="1" value={value} placeholder="Not in the book" onChange={(e) => setValue(e.target.value)} autoFocus />;
  } else {
    input = <input value={value} onChange={(e) => setValue(e.target.value)} autoFocus />;
  }

  return (
    <form className="field-editor" onSubmit={save}>
      {error && <div className="form-error">{error}</div>}
      {input}
      {field === 'lyrics' && <span className="field-hint">One section per block, headed like [Verse 1] or [Chorus].</span>}
      {canOctave && (
        <label className="field-editor-octave">
          {field === 'key' ? 'Octave the key note plays in' : 'Octave the first note plays in'}
          <select value={octave} onChange={(e) => setOctave(e.target.value)}>
            <option value="middle">Middle (from middle C up)</option>
            <option value="high">High (an octave up)</option>
          </select>
        </label>
      )}
      {pitchField && firstSlide && (
        <img className="field-editor-slide" src={firstSlide} alt="First slide" />
      )}
      <div className="field-editor-actions">
        <button type="submit" className="primary-btn" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        <button type="button" className="secondary-btn" onClick={onCancel} disabled={saving}>Cancel</button>
        <span className="field-hint">Saving marks this field as checked by you.</span>
      </div>
    </form>
  );
}
