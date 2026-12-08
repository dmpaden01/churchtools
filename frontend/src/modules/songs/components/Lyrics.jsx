// Lyrics in sung order: "[Verse 1]" lines become headings. While the lyrics
// are unverified, words OCR was unsure of are underlined as a checking aid.
export default function Lyrics({ lyrics, doubtful = [] }) {
  if (!lyrics) return <p className="field-empty">No lyrics yet.</p>;
  const doubt = new Set(doubtful.map((w) => w.toLowerCase()));
  return (
    <div className="lyrics">
      {lyrics.split('\n').map((line, i) => {
        const heading = line.match(/^\[(.+)\]$/);
        if (heading) return <h4 key={i}>{heading[1]}</h4>;
        if (!line.trim()) return <div key={i} className="lyrics-gap" />;
        if (!doubt.size) return <p key={i}>{line}</p>;
        return (
          <p key={i}>
            {line.split(/(\s+)/).map((part, j) => (
              doubt.has(part.replace(/[^A-Za-z'’]/g, '').toLowerCase())
                ? <span key={j} className="lyrics-doubtful" title="OCR wasn't sure of this word">{part}</span>
                : part
            ))}
          </p>
        );
      })}
    </div>
  );
}
