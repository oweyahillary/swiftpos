// Puts the training media (media.cjs: every video, subtitle track, poster and sample spreadsheet) into the R2 bucket the
// media site reads (apps/website/media: https://media.zaptill.co.ke/<key>). Plain S3 PUTs signed with AWS Signature V4 (node:crypto + fetch, no packages).
//
//   node upload-r2.cjs --dry-run                 what would go up, from which file, and the total size (no network)
//   node upload-r2.cjs                           upload every library
//   node upload-r2.cjs --only web/hotels         one library (desktop/hotels | desktop/minimarts | web/hotels | web/minimarts)
//   node upload-r2.cjs --force                   upload even when the stored copy is the same
//   node upload-r2.cjs --selftest                check the signing against AWS's published example, then stop
//
// The keys are read at run time from C:\Users\<you>\.zaptill\r2.env (outside the repo; R2_ENV=<file> to use another):
//   R2_ENDPOINT=https://<account id>.r2.cloudflarestorage.com
//   R2_ACCESS_KEY_ID=…   R2_SECRET_ACCESS_KEY=…   R2_BUCKET=zaptill-media
// Nothing secret is ever printed. An object whose stored ETag (its MD5) and type already match is skipped, so a re-run
// only sends what changed. At the end three random objects are checked through the media site (MEDIA_BASE, default
// https://media.zaptill.co.ke): that works once apps/website/media is deployed with its MEDIA binding.
const fs = require('fs'); const path = require('path'); const os = require('os'); const crypto = require('crypto');

const argv = process.argv.slice(2);
const flag = (f) => argv.includes(f);
const opt = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : undefined; };
const DRY = flag('--dry-run'); const FORCE = flag('--force'); const ONLY = opt('--only');
const MEDIA_BASE = (process.env.MEDIA_BASE || 'https://media.zaptill.co.ke').replace(/\/+$/, '');
const ENV_FILE = process.env.R2_ENV || path.join(os.homedir(), '.zaptill', 'r2.env');
const CONCURRENCY = 4;
const CACHE = 'public, max-age=86400';

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest();
const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
// RFC 3986 encoding for the path, as S3 wants it (each segment; "/" kept).
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

// AWS Signature V4 for one request. headers: lower-case names, all of them signed (host is added from the URL).
function sign({ method, url, headers, payloadHash, accessKeyId, secretAccessKey, region = 'auto', service = 's3', now = new Date() }) {
  const u = new URL(url);
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const day = amzDate.slice(0, 8);
  const h = { ...headers, host: u.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  const names = Object.keys(h).map((k) => k.toLowerCase()).sort();
  const lower = Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), String(v).trim().replace(/\s+/g, ' ')]));
  const query = [...u.searchParams].map(([k, v]) => [enc(k), enc(v)]).sort(([a, x], [b, y]) => (a === b ? (x < y ? -1 : 1) : a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`).join('&');
  const canonical = [method, u.pathname, query, names.map((n) => `${n}:${lower[n]}\n`).join(''), names.join(';'), payloadHash].join('\n');
  const scope = `${day}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const key = hmac(hmac(hmac(hmac('AWS4' + secretAccessKey, day), region), service), 'aws4_request');
  const signature = crypto.createHmac('sha256', key).update(toSign).digest('hex');
  const out = { ...h, authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}` };
  delete out.host;   // fetch sets it from the URL
  return out;
}

// The GET example in AWS's SigV4 documentation (S3, "Example: GET Object"): the signature must come out exactly.
function selftest() {
  const out = sign({ method: 'GET', url: 'https://examplebucket.s3.amazonaws.com/test.txt', headers: { range: 'bytes=0-9' },
    payloadHash: sha256(''), accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    region: 'us-east-1', now: new Date('2013-05-24T00:00:00Z') });
  const want = 'f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41';
  const got = out.authorization.split('Signature=')[1];
  console.log(got === want ? 'SigV4 self-test passed' : `SigV4 self-test FAILED: ${got}`);
  return got === want;
}

function readEnv() {
  if (!fs.existsSync(ENV_FILE)) return null;
  const env = {};
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#')) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return env;
}
const NEEDED = ['R2_ENDPOINT', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'];

// An S3 error body, cut to its code and message (it can echo the access key id and the string signed: not printed).
async function why(res) {
  const t = await res.text().catch(() => '');
  const code = (/<Code>([^<]*)<\/Code>/.exec(t) || [])[1]; const msg = (/<Message>([^<]*)<\/Message>/.exec(t) || [])[1];
  return `HTTP ${res.status}${code ? ` ${code}` : ''}${msg ? `: ${msg}` : ''}`;
}

async function main() {
  if (flag('--selftest')) process.exit(selftest() ? 0 : 1);
  if (!selftest()) process.exit(1);
  const { objects } = require('./media.cjs');
  const all = objects(ONLY);
  const items = all.map((o) => ({ ...o, path: o.file ? o.file() : null }));
  const missing = items.filter((o) => (o.file ? !o.path : !o.body()));
  const bytes = items.reduce((a, o) => a + (o.path ? fs.statSync(o.path).size : (o.body()?.length || 0)), 0);
  console.log(`${items.length} objects${ONLY ? ` in ${ONLY}` : ''}, ${mb(bytes)} in all${missing.length ? `, ${missing.length} MISSING` : ''}`);
  for (const o of missing) console.log(`  missing: ${o.key}`);

  const env = readEnv();
  const lacking = env ? NEEDED.filter((k) => !env[k]) : NEEDED;
  if (DRY) {
    const ROOT = path.resolve(__dirname, '../../../..');
    for (const o of items) console.log(`  ${o.key.padEnd(58)} ${o.path ? path.relative(ROOT, o.path) : '(subtitles from the timeline)'}`);
    console.log(env ? (lacking.length ? `${ENV_FILE}: missing ${lacking.join(', ')}` : `${ENV_FILE}: all four settings present`) : `${ENV_FILE} not found (needed for the real upload)`);
    console.log('Dry run: nothing sent.');
    return;
  }
  if (!env || lacking.length) { console.error(env ? `${ENV_FILE} lacks ${lacking.join(', ')}` : `${ENV_FILE} not found`); process.exit(1); }
  if (missing.length) { console.error('Some files are missing (above): render them first, or upload one library with --only.'); process.exit(1); }

  const endpoint = env.R2_ENDPOINT.replace(/\/+$/, '');
  const creds = { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY };
  const urlOf = (key) => `${endpoint}/${enc(env.R2_BUCKET)}/${key.split('/').map(enc).join('/')}`;

  const done = { put: 0, same: 0, failed: 0, sent: 0 }; let n = 0;
  async function one(o) {
    const body = o.path ? fs.readFileSync(o.path) : o.body();
    const md5 = crypto.createHash('md5').update(body);
    const md5hex = md5.copy().digest('hex'); const md5b64 = md5.digest('base64');
    const url = urlOf(o.key); const tag = `[${String(++n).padStart(String(items.length).length)}/${items.length}]`;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        if (!FORCE) {
          const head = await fetch(url, { method: 'HEAD', headers: sign({ method: 'HEAD', url, headers: {}, payloadHash: sha256(''), ...creds }) });
          if (head.ok && (head.headers.get('etag') || '').replace(/"/g, '') === md5hex && head.headers.get('content-type') === o.type
            && head.headers.get('cache-control') === CACHE) { done.same++; console.log(`${tag} same     ${o.key}`); return; }
        }
        const headers = { 'content-type': o.type, 'cache-control': CACHE, 'content-md5': md5b64 };
        if (o.key.startsWith('training/samples/')) headers['content-disposition'] = `attachment; filename="${o.key.split('/').pop()}"`;
        const res = await fetch(url, { method: 'PUT', body, headers: sign({ method: 'PUT', url, headers, payloadHash: sha256(body), ...creds }) });
        if (!res.ok) throw new Error(await why(res));
        done.put++; done.sent += body.length; console.log(`${tag} uploaded ${o.key} (${mb(body.length)})`); return;
      } catch (e) {
        if (attempt === 3) { done.failed++; console.log(`${tag} FAILED   ${o.key}: ${e.message}`); return; }
        await new Promise((r) => setTimeout(r, 1500 * attempt));
      }
    }
  }
  const queue = [...items];
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => { while (queue.length) await one(queue.shift()); }));
  console.log(`\nUploaded ${done.put} (${mb(done.sent)}), already there ${done.same}, failed ${done.failed}.`);

  // Through the media site: does it serve them? (404 everywhere = apps/website/media is not deployed yet.)
  const pick = [...items].sort(() => Math.random() - 0.5).slice(0, 3);
  let served = 0; let notFound = 0;
  for (const o of pick) {
    try {
      const r = await fetch(`${MEDIA_BASE}/${o.key}`, { method: 'HEAD' });
      if (r.ok) served++; else if (r.status === 404) notFound++;
      console.log(`check ${MEDIA_BASE}/${o.key}: HTTP ${r.status}${r.ok ? `, ${r.headers.get('content-type')}, ${r.headers.get('content-length') || '?'} bytes` : ''}`);
    } catch (e) { console.log(`check ${MEDIA_BASE}/${o.key}: ${e.message}`); }
  }
  if (served === pick.length) console.log('The media site serves them.');
  else if (notFound === pick.length) console.log('Not served yet: deploy apps/website/media (see its _worker.js) with the R2 binding MEDIA, then re-run to check.');
  if (done.failed) process.exit(1);
}

// The signing and the key file are shared with the marketing review upload (../marketing/review.cjs).
module.exports = { sign, readEnv, why, enc, sha256, NEEDED, ENV_FILE };

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
