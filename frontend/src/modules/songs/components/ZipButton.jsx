// One zip of every song's slide file, numbered in service order.
// published: download the published copy (the view mode).
export default function ZipButton({ list, items = list.items, published = false }) {
  const songs = items.filter((i) => i.kind === 'song' && i.song?.files?.slides).length;
  if (!songs) return null;
  return (
    <p className="list-zip">
      <a className="secondary-btn" href={`/api/song-lists/${list._id}/slides.zip${published ? '?version=published' : ''}`}>
        Download all slides (.zip, {songs} song{songs === 1 ? '' : 's'})
      </a>
    </p>
  );
}
