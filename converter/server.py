"""Converter service for the songs module (stdlib only).

POST /slides  body = a .ppt/.pptx/.pdf file, header X-Filename = its name.
  Returns JSON: {"pages": [{"text": slide text layer,
                            "lines": [{"text": ..., "words": [[word, confidence], ...]}],
                            "image": base64 JPEG}, ...]}
  "lines" is Tesseract OCR of the rendered slide (what's actually visible,
  including text placed over pictures); "text" is the file's own text.
  Each OCR line also has "top"/"bottom" as fractions of the slide height,
  so callers can tell titles and footers from lyrics.
POST /pdf     same body; returns the file converted to PDF (for full scores).
POST /csv     body = a .xls/.xlsx spreadsheet; returns its first sheet as CSV
  (used to read the songbook index during bulk import).
GET  /health  200 when up.

Up to CONVERTER_WORKERS conversions run at once, each with its own
LibreOffice profile so they don't collide.
"""
import base64
import json
import os
import queue
import shutil
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BYTES = 150 * 1024 * 1024
ALLOWED = {'.ppt', '.pptx', '.pps', '.ppsx', '.pdf'}
SPREADSHEETS = {'.xls', '.xlsx', '.ods'}
WORKERS = int(os.environ.get('CONVERTER_WORKERS', '4'))

# The church's slide files declare "Times" as a fixed-width font. Windows
# ignores that and draws Times New Roman; LibreOffice honours it and falls
# back to a typewriter font, so titles and footers look wrong (and long
# titles run off the slide). Its font replacement table fixes that.
FONT_REPLACEMENTS = {
    'Times': 'Liberation Serif',
    'Times New Roman': 'Liberation Serif',
}


def seed_profile(profile):
    pairs = ''.join(
        f'<node oor:name="_{i}" oor:op="replace">'
        '<prop oor:name="Always" oor:op="fuse"><value>true</value></prop>'
        '<prop oor:name="OnScreenOnly" oor:op="fuse"><value>false</value></prop>'
        f'<prop oor:name="ReplaceFont" oor:op="fuse"><value>{font}</value></prop>'
        f'<prop oor:name="SubstituteFont" oor:op="fuse"><value>{replacement}</value></prop>'
        '</node>'
        for i, (font, replacement) in enumerate(FONT_REPLACEMENTS.items()))
    os.makedirs(os.path.join(profile, 'user'), exist_ok=True)
    with open(os.path.join(profile, 'user', 'registrymodifications.xcu'), 'w') as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n'
                '<oor:items xmlns:oor="http://openoffice.org/2001/registry" '
                'xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n'
                '<item oor:path="/org.openoffice.Office.Common/Font/Substitution">'
                '<prop oor:name="Replacement" oor:op="fuse"><value>true</value></prop></item>\n'
                f'<item oor:path="/org.openoffice.Office.Common/Font/Substitution/FontPairs">{pairs}</item>\n'
                '</oor:items>\n')


# Each slot is a LibreOffice profile directory; holding one = a worker.
slots = queue.Queue()
for n in range(WORKERS):
    seed_profile(f'/tmp/lo-profile-{n}')
    slots.put(f'/tmp/lo-profile-{n}')


def run(cmd, timeout):
    return subprocess.run(cmd, capture_output=True, timeout=timeout, check=True)


def to_pdf(src, workdir, profile):
    if src.lower().endswith('.pdf'):
        return src
    run(['soffice', f'-env:UserInstallation=file://{profile}', '--headless',
         '--convert-to', 'pdf', '--outdir', workdir, src], timeout=240)
    pdf = os.path.splitext(src)[0] + '.pdf'
    if not os.path.exists(pdf):
        raise RuntimeError('Could not convert the file - is it a valid PowerPoint file?')
    return pdf


def page_count(pdf):
    out = run(['pdfinfo', pdf], timeout=30).stdout.decode('utf-8', 'replace')
    for line in out.splitlines():
        if line.startswith('Pages:'):
            return int(line.split()[1])
    return 0


def ocr_lines(png):
    tsv = run(['tesseract', png, '-', '--psm', '4', 'tsv'], timeout=120).stdout.decode('utf-8', 'replace')
    lines = {}
    order = []
    page_height = 1
    for row in tsv.splitlines()[1:]:
        cols = row.split('\t')
        if len(cols) < 12:
            continue
        if cols[0] == '1':
            page_height = max(1, int(cols[9]))
        if cols[0] != '5' or not cols[11].strip():
            continue
        key = (cols[2], cols[3], cols[4])  # block, paragraph, line
        top, height = int(cols[7]), int(cols[9])
        if key not in lines:
            lines[key] = {'words': [], 'top': top, 'bottom': top + height}
            order.append(key)
        line = lines[key]
        line['words'].append([cols[11], round(float(cols[10]))])
        line['top'] = min(line['top'], top)
        line['bottom'] = max(line['bottom'], top + height)
    return [{
        'text': ' '.join(w for w, _ in lines[k]['words']),
        'words': lines[k]['words'],
        'top': round(lines[k]['top'] / page_height, 3),
        'bottom': round(lines[k]['bottom'] / page_height, 3),
    } for k in order]


def slides(src, workdir, profile):
    pdf = to_pdf(src, workdir, profile)
    pages = []
    for i in range(1, page_count(pdf) + 1):
        text = run(['pdftotext', '-layout', '-f', str(i), '-l', str(i), pdf, '-'], timeout=60).stdout.decode('utf-8', 'replace')
        base = os.path.join(workdir, f'p{i}')
        run(['pdftoppm', '-r', '200', '-gray', '-png', '-singlefile', '-f', str(i), '-l', str(i), pdf, base + '-ocr'], timeout=60)
        run(['pdftoppm', '-jpeg', '-jpegopt', 'quality=85', '-scale-to-x', '1280', '-scale-to-y', '-1',
             '-singlefile', '-f', str(i), '-l', str(i), pdf, base + '-view'], timeout=60)
        with open(base + '-view.jpg', 'rb') as f:
            image = base64.b64encode(f.read()).decode('ascii')
        pages.append({'text': text, 'lines': ocr_lines(base + '-ocr.png'), 'image': image})
    return pages


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print('%s - %s' % (self.address_string(), fmt % args))

    def send(self, status, body, content_type='application/json'):
        if isinstance(body, (dict, list)):
            body = json.dumps(body).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == '/health':
            self.send(200, {'ok': True})
        else:
            self.send(404, {'error': 'Not found'})

    def do_POST(self):
        if self.path not in ('/slides', '/pdf', '/csv'):
            return self.send(404, {'error': 'Not found'})
        name = os.path.basename(self.headers.get('X-Filename', ''))
        ext = os.path.splitext(name)[1].lower()
        length = int(self.headers.get('Content-Length', '0'))
        if ext not in (SPREADSHEETS if self.path == '/csv' else ALLOWED):
            return self.send(400, {'error': f'Unsupported file type "{ext}".'})
        if not 0 < length <= MAX_BYTES:
            return self.send(400, {'error': 'File is empty or too large.'})
        data = self.rfile.read(length)

        profile = slots.get()
        workdir = tempfile.mkdtemp(prefix='convert-')
        try:
            src = os.path.join(workdir, 'input' + ext)
            with open(src, 'wb') as f:
                f.write(data)
            if self.path == '/csv':
                run(['soffice', f'-env:UserInstallation=file://{profile}', '--headless',
                     '--convert-to', 'csv:Text - txt - csv (StarCalc):44,34,76', '--outdir', workdir, src], timeout=120)
                csv = os.path.splitext(src)[0] + '.csv'
                if not os.path.exists(csv):
                    raise RuntimeError('Could not read the spreadsheet.')
                with open(csv, 'rb') as f:
                    self.send(200, f.read(), 'text/csv; charset=utf-8')
            elif self.path == '/pdf':
                with open(to_pdf(src, workdir, profile), 'rb') as f:
                    self.send(200, f.read(), 'application/pdf')
            else:
                self.send(200, {'pages': slides(src, workdir, profile)})
        except subprocess.TimeoutExpired:
            self.send(422, {'error': 'Converting the file took too long.'})
        except (subprocess.CalledProcessError, RuntimeError) as err:
            detail = getattr(err, 'stderr', b'') or b''
            print('conversion failed:', err, detail.decode('utf-8', 'replace')[:500])
            self.send(422, {'error': str(err) if isinstance(err, RuntimeError) else 'Could not read the file.'})
        except Exception as err:  # never drop the connection without an answer
            print('unexpected error:', repr(err))
            self.send(500, {'error': 'The converter hit an unexpected error.'})
        finally:
            shutil.rmtree(workdir, ignore_errors=True)
            slots.put(profile)


if __name__ == '__main__':
    print(f'Converter listening on :8080 with {WORKERS} worker(s)')
    ThreadingHTTPServer(('', 8080), Handler).serve_forever()
