// media.zaptill.co.ke: the training videos, subtitles, posters and sample spreadsheets of the website's /learn pages,
// served from R2. Its own Cloudflare Pages project, "zaptill-media" (direct upload, not built from git), with an R2
// bucket binding MEDIA → bucket zaptill-media (Production and Preview). This folder is that project; the website's own
// build (Astro: src/ and public/) never includes it.
//
//   Deploy (from the repo root, with CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID set):
//     npx wrangler@4 pages deploy apps/website/media --project-name zaptill-media --branch main
//   Try it locally against a local bucket:
//     npx wrangler@4 pages dev apps/website/media --r2 MEDIA
//
// GET or HEAD /<key>, key = training/… (apps/website/tools/training/media.cjs names them; upload-r2.cjs puts them in the
// bucket). Range requests answer 206 with Content-Range, so a video seeks without downloading the whole file;
// If-None-Match / If-Modified-Since answer 304. Only keys under training/ are served; any other path gets the small
// index page (or 404). The website plays the videos from another origin, so the subtitle track (and the video, which the
// page loads with crossorigin="anonymous") needs CORS: allowed for the website's addresses only.

const ORIGINS = new Set(['https://www.zaptill.co.ke', 'https://zaptill.co.ke', 'https://zaptill.pages.dev', 'http://localhost:4321']);
// Preview deployments of the website (https://<hash>.zaptill.pages.dev) may play them too.
const PREVIEW = /^https:\/\/[a-z0-9-]+\.zaptill\.pages\.dev$/;

const TYPES = {
  mp4: 'video/mp4',
  vtt: 'text/vtt; charset=utf-8',
  jpg: 'image/jpeg',
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
const KEY = /^training\/(?:[a-z0-9][a-z0-9._-]*\/)*[a-z0-9][a-z0-9._-]*\.(mp4|vtt|jpg|csv|xlsx)$/;

function cors(request) {
  const origin = request.headers.get('Origin');
  const h = { Vary: 'Origin' };
  if (origin && (ORIGINS.has(origin) || PREVIEW.test(origin))) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Expose-Headers'] = 'Accept-Ranges, Content-Length, Content-Range, ETag';
  }
  return h;
}

const text = (request, status, body, extra = {}) => new Response(body, {
  status,
  headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...cors(request), ...extra },
});

function headersFor(request, key, obj) {
  const h = new Headers(cors(request));
  obj.writeHttpMetadata(h);
  if (!h.get('Content-Type')) h.set('Content-Type', TYPES[key.split('.').pop()]);
  if (key.startsWith('training/samples/')) h.set('Content-Disposition', `attachment; filename="${key.split('/').pop()}"`);
  h.set('ETag', obj.httpEtag);
  h.set('Accept-Ranges', 'bytes');
  h.set('Cache-Control', 'public, max-age=86400');
  h.set('X-Content-Type-Options', 'nosniff');
  return h;
}

async function serve(request, env, key) {
  if (!env.MEDIA) return text(request, 503, 'Media storage is not connected (R2 binding MEDIA)\n');

  if (request.method === 'HEAD') {
    const obj = await env.MEDIA.head(key);
    if (!obj) return text(request, 404, 'Not found\n');
    const h = headersFor(request, key, obj);
    h.set('Content-Length', String(obj.size));
    return new Response(null, { status: 200, headers: h });
  }

  const ranged = request.headers.has('Range');
  let obj;
  try {
    obj = await env.MEDIA.get(key, { range: ranged ? request.headers : undefined, onlyIf: request.headers });
  } catch {
    // A range past the end of the file.
    const head = await env.MEDIA.head(key);
    if (!head) return text(request, 404, 'Not found\n');
    return text(request, 416, 'Range not satisfiable\n', { 'Content-Range': `bytes */${head.size}` });
  }
  if (!obj) return text(request, 404, 'Not found\n');
  const h = headersFor(request, key, obj);
  // A precondition failed: If-None-Match / If-Modified-Since = the browser's copy is current (304); If-Match /
  // If-Unmodified-Since = the object changed (412).
  if (!('body' in obj) || !obj.body) {
    const fresh = request.headers.has('If-None-Match') || request.headers.has('If-Modified-Since');
    return new Response(null, { status: fresh ? 304 : 412, headers: h });
  }
  if (ranged && obj.range) {
    const r = obj.range;
    const start = r.suffix !== undefined ? Math.max(0, obj.size - r.suffix) : (r.offset ?? 0);
    const end = r.suffix !== undefined ? obj.size - 1 : Math.min(obj.size - 1, start + (r.length ?? obj.size - start) - 1);
    h.set('Content-Range', `bytes ${start}-${end}/${obj.size}`);
    h.set('Content-Length', String(end - start + 1));
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set('Content-Length', String(obj.size));
  return new Response(obj.body, { status: 200, headers: h });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...cors(request), 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Range', 'Access-Control-Max-Age': '86400' } });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return text(request, 405, 'Method not allowed\n', { Allow: 'GET, HEAD, OPTIONS' });
    let key;
    try { key = decodeURIComponent(url.pathname.slice(1)); } catch { return text(request, 404, 'Not found\n'); }
    if (key.startsWith('training/')) {
      if (!KEY.test(key) || key.includes('..')) return text(request, 404, 'Not found\n');
      return serve(request, env, key);
    }
    // The index page (and robots.txt), from this folder's static files.
    if (url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/robots.txt') return env.ASSETS.fetch(request);
    return text(request, 404, 'Not found\n');
  },
};
