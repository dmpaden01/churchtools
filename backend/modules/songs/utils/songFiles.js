// Song files on disk: SONGS_DIR/<song id>/<random name>. Every write uses a
// fresh name (so file URLs can be cached forever and a replaced file can be
// deleted without racing a reader), and the song document records the names.
import { promises as fs, mkdirSync } from 'fs';
import path from 'path';
import crypto from 'crypto';

const SONGS_DIR = process.env.SONGS_DIR || path.join(process.cwd(), 'data/songs');
mkdirSync(SONGS_DIR, { recursive: true });

const randomName = () => crypto.randomBytes(6).toString('hex');

export function songDir(songId) {
  return path.join(SONGS_DIR, String(songId));
}

export function songFilePath(songId, filename) {
  return path.join(songDir(songId), path.basename(filename));
}

export const imageName = (prefix, index) => `${prefix}-${String(index + 1).padStart(3, '0')}.jpg`;

const extensionOf = (name) => (path.extname(name || '').toLowerCase() || '.bin');

// Saves the original slide file plus one JPEG per slide; returns the
// `files` fields to merge into the song.
export async function saveSlides(songId, { buffer, originalName, contentType }, images) {
  await fs.mkdir(songDir(songId), { recursive: true });
  const filename = `slides-${randomName()}${extensionOf(originalName)}`;
  await fs.writeFile(songFilePath(songId, filename), buffer);
  const imagePrefix = `img-${randomName()}`;
  await Promise.all(images.map((image, i) => fs.writeFile(songFilePath(songId, imageName(imagePrefix, i)), image)));
  return {
    slides: { filename, originalName, contentType, size: buffer.length },
    imagePrefix,
    slideCount: images.length,
  };
}

export async function saveScore(songId, { buffer, originalName, contentType }) {
  await fs.mkdir(songDir(songId), { recursive: true });
  const filename = `score-${randomName()}${extensionOf(originalName)}`;
  await fs.writeFile(songFilePath(songId, filename), buffer);
  return { filename, originalName, contentType, size: buffer.length };
}

// Removes old files after a replacement. `files` is the song's previous
// files object (or the parts of it being replaced).
export async function deleteSlideFiles(songId, files) {
  if (!files) return;
  const jobs = [];
  if (files.slides?.filename) jobs.push(fs.rm(songFilePath(songId, files.slides.filename), { force: true }));
  for (let i = 0; files.imagePrefix && i < (files.slideCount || 0); i++) {
    jobs.push(fs.rm(songFilePath(songId, imageName(files.imagePrefix, i)), { force: true }));
  }
  await Promise.all(jobs);
}

export async function deleteScoreFile(songId, score) {
  if (score?.filename) await fs.rm(songFilePath(songId, score.filename), { force: true });
}

export async function deleteAllSongFiles(songId) {
  await fs.rm(songDir(songId), { recursive: true, force: true });
}
