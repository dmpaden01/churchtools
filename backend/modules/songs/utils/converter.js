// Client for the converter service (converter/server.py), which turns
// PowerPoint files into slide images + OCR text and full scores into PDF.
import path from 'path';

const CONVERTER_URL = process.env.CONVERTER_URL || 'http://localhost:8080';

async function post(endpoint, buffer, filename) {
  let res;
  try {
    res = await fetch(`${CONVERTER_URL}${endpoint}`, {
      method: 'POST',
      headers: { 'X-Filename': path.basename(filename), 'Content-Type': 'application/octet-stream' },
      body: buffer,
      signal: AbortSignal.timeout(10 * 60 * 1000),
    });
  } catch (err) {
    throw new Error(`The file converter isn't reachable (${err.message}).`);
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `The file converter failed (${res.status}).`);
  }
  return res;
}

// -> [{ text, lines: [{ text, words: [[word, confidence]], top, bottom }], image: Buffer }]
export async function convertSlides(buffer, filename) {
  const { pages } = await (await post('/slides', buffer, filename)).json();
  return pages.map((page) => ({ ...page, image: Buffer.from(page.image, 'base64') }));
}

export async function convertToPdf(buffer, filename) {
  return Buffer.from(await (await post('/pdf', buffer, filename)).arrayBuffer());
}

export async function convertToCsv(buffer, filename) {
  return (await post('/csv', buffer, filename)).text();
}
