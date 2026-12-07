// The training media on this computer, served the way the media site (apps/website/media, https://media.zaptill.co.ke) serves them from R2, so the
// /learn pages can be previewed before (or without) an upload:
//
//   node serve-media.cjs [--port 4400]
//   then build the site against it:  PUBLIC_MEDIA_BASE=http://localhost:4400 npm run build && npm run preview
//
// Keys (media.cjs) are served at /<key>, like the media site (and at /media/<key> too). Range requests (206) let the
// video seek; CORS lets the preview at :4321 read the subtitles. Files are looked up on every request, so a lesson the
// re-render has just written is served at once. Local preview only: it listens on 127.0.0.1.
const http = require('http'); const fs = require('fs');
const { objects } = require('./media.cjs');

const i = process.argv.indexOf('--port'); const PORT = Number(i > 0 ? process.argv[i + 1] : 4400);
const BY_KEY = new Map(objects().map((o) => [o.key, o]));

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Range',
  'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Length, Content-Range, ETag',
};

// "bytes=a-b", "bytes=a-", "bytes=-n" (one range; a video element asks for one) → [start, end] or 'bad'.
function range(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return 'bad';
  let start, end;
  if (m[1] === '') { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
  return start > end || start >= size ? 'bad' : [start, end];
}

const server = http.createServer((req, res) => {
  const send = (code, headers, body) => { res.writeHead(code, { ...CORS, ...headers }); res.end(req.method === 'HEAD' ? undefined : body); };
  if (req.method === 'OPTIONS') return send(204, {});
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { Allow: 'GET, HEAD, OPTIONS' });
  const key = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/(media\/)?/, '');
  const o = BY_KEY.get(key);
  const body = o && o.body ? o.body() : null;
  const file = o && o.file ? o.file() : null;
  if (!body && !file) { console.log(`404 ${key}`); return send(404, { 'Content-Type': 'text/plain' }, 'Not found\n'); }

  const size = body ? body.length : fs.statSync(file).size;
  const base = { 'Content-Type': o.type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  if (key.startsWith('training/samples/')) base['Content-Disposition'] = `attachment; filename="${key.split('/').pop()}"`;
  let start = 0; let end = size - 1; let code = 200;
  if (req.headers.range) {
    const r = range(req.headers.range, size);
    if (r === 'bad') return send(416, { ...base, 'Content-Range': `bytes */${size}` });
    [start, end] = r; code = 206; base['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  res.writeHead(code, { ...CORS, ...base, 'Content-Length': end - start + 1 });
  if (req.method === 'HEAD') return res.end();
  if (body) return res.end(body.subarray(start, end + 1));
  fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => console.log(`Training media: ${BY_KEY.size} keys at http://localhost:${PORT}/media/<key> (Ctrl+C to stop)`));
