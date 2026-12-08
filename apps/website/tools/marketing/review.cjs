// Shares the marketing videos for review by an UNLISTED link: a page listing every rendered video (poster, length,
// who it is for, its chapters) with a player and captions, all under https://media.zaptill.co.ke/review/<token>/.
// The media site (apps/website/media/_worker.js) serves review/<token>/… with noindex and no-referrer; nothing links
// there. Anyone holding the link can watch, so share it only with people who should see the videos.
//
//   node review.cjs --dry-run     build the page and list what would go up (nothing sent)
//   node review.cjs               upload the page, videos, posters and captions (unchanged files are skipped)
//   node review.cjs --new-link    make a new token (the old link keeps working until its files are deleted from R2)
//
// The token lives OUTSIDE the repo, in C:\Users\<you>\.zaptill\review-token (made on first use), so the link is never
// committed. The R2 keys come from r2.env, as for the training media (../training/upload-r2.cjs, whose signing this uses).
const fs = require('fs'); const path = require('path'); const os = require('os'); const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { sign, readEnv, why, enc, sha256, NEEDED, ENV_FILE } = require('../training/upload-r2.cjs');

const argv = process.argv.slice(2);
const DRY = argv.includes('--dry-run');
const VIDEOS = path.resolve(__dirname, '../../../../docs/marketing/videos');
const SPECS = path.join(__dirname, 'specs');
const BASE = 'https://media.zaptill.co.ke';
const TOKEN_FILE = path.join(os.homedir(), '.zaptill', 'review-token');
const TYPES = { mp4: 'video/mp4', jpg: 'image/jpeg', vtt: 'text/vtt; charset=utf-8', html: 'text/html; charset=utf-8' };
const CACHE = 'private, max-age=3600';

function token() {
  if (!argv.includes('--new-link') && fs.existsSync(TOKEN_FILE)) {
    const t = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
    if (/^[a-z0-9]{24,64}$/.test(t)) return t;
  }
  // 32 characters from [a-z0-9]: about 165 bits, not guessable.
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789'; let t = '';
  for (const b of crypto.randomBytes(64)) { if (b < 252) t += abc[b % 36]; if (t.length === 32) break; }
  fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true }); fs.writeFileSync(TOKEN_FILE, t + '\n');
  return t;
}

const srtToVtt = (s) => 'WEBVTT\n\n' + s.replace(/\r/g, '').replace(/^\d+\n(?=\d\d:)/gm, '').replace(/(\d\d:\d\d:\d\d),(\d{3})/g, '$1.$2');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
const duration = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim());

// The rendered videos, in the specs' order, with what the page says about each.
function videos() {
  return fs.readdirSync(SPECS).filter((f) => f.endsWith('.cjs')).sort().map((f) => require(path.join(SPECS, f)))
    .filter((s) => fs.existsSync(path.join(VIDEOS, s.slug + '.mp4')))
    .map((s) => ({ ...s, seconds: duration(path.join(VIDEOS, s.slug + '.mp4')) }));
}

function page(list, dir) {
  const groups = [];
  for (const v of list) { let g = groups.find((x) => x.name === v.series); if (!g) groups.push(g = { name: v.series, items: [] }); g.items.push(v); }
  const card = (v) => `
    <article class="v" id="${esc(v.slug)}">
      <video controls preload="none" playsinline poster="${dir}${esc(v.slug)}.jpg">
        <source src="${dir}${esc(v.slug)}.mp4" type="video/mp4">
        <track kind="captions" srclang="en" label="English" src="${dir}${esc(v.slug)}.vtt">
      </video>
      <div class="meta">
        <h3>${esc(v.title)} <span>${clock(v.seconds)}</span></h3>
        <p class="sub">${esc(v.subtitle)}</p>
        <p class="for"><b>For:</b> ${esc(v.audience)}</p>
        <ol>${v.chapters.map((c) => `<li>${esc(c.title)}</li>`).join('')}</ol>
        <a href="${dir}${esc(v.slug)}.mp4" download>Download the video</a>
      </div>
    </article>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="referrer" content="no-referrer">
<title>ZapTill marketing videos (for review)</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; background: #0b1416; color: #e6efee; }
  header, main { max-width: 1100px; margin: 0 auto; padding: 24px 20px; }
  header h1 { margin: 0 0 6px; font-size: 28px; } header p { margin: 0; color: #9db3b1; }
  .note { margin-top: 12px; padding: 10px 14px; border-radius: 10px; background: #13282b; color: #b8d4d0; font-size: 14px; }
  h2 { margin: 36px 0 12px; font-size: 20px; color: #5fd3c0; }
  .v { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 20px; padding: 16px; margin-bottom: 16px;
       border-radius: 14px; background: #10201f; border: 1px solid #1d3534; }
  video { width: 100%; border-radius: 10px; background: #000; aspect-ratio: 16 / 9; }
  h3 { margin: 0 0 4px; font-size: 19px; } h3 span { font-weight: 400; color: #9db3b1; font-size: 15px; margin-left: 6px; }
  .sub { margin: 0 0 8px; color: #cfe1df; } .for { margin: 0 0 8px; font-size: 14px; color: #9db3b1; }
  ol { margin: 0 0 10px; padding-left: 20px; font-size: 14px; color: #b8d4d0; }
  a { color: #5fd3c0; font-size: 14px; }
  @media (max-width: 760px) { .v { grid-template-columns: 1fr; } }
</style></head>
<body>
<header>
  <h1>ZapTill marketing videos</h1>
  <p>${list.length} videos for review · real ZapTill screens on demo data · captions on screen (and as a track)</p>
  <div class="note">Private review page: not linked anywhere and hidden from search engines. Anyone with this link can watch, so share it only with people who should.</div>
</header>
<main>${groups.map((g) => `
  <h2>${esc(g.name)}</h2>${g.items.map(card).join('')}`).join('')}
</main>
</body></html>
`;
}

async function main() {
  const t = token(); const dir = `/review/${t}/`;
  const list = videos();
  if (!list.length) { console.error(`No rendered videos in ${VIDEOS}`); process.exit(1); }
  const items = [{ key: `review/${t}/index.html`, type: TYPES.html, body: () => Buffer.from(page(list, dir), 'utf8') }];
  for (const v of list) {
    const f = (ext) => path.join(VIDEOS, `${v.slug}.${ext}`);
    items.push({ key: `review/${t}/${v.slug}.mp4`, type: TYPES.mp4, body: () => fs.readFileSync(f('mp4')), size: fs.statSync(f('mp4')).size });
    items.push({ key: `review/${t}/${v.slug}.jpg`, type: TYPES.jpg, body: () => fs.readFileSync(f('jpg')) });
    items.push({ key: `review/${t}/${v.slug}.vtt`, type: TYPES.vtt, body: () => Buffer.from(srtToVtt(fs.readFileSync(f('srt'), 'utf8')), 'utf8') });
  }
  const total = list.reduce((a, v) => a + fs.statSync(path.join(VIDEOS, v.slug + '.mp4')).size, 0);
  console.log(`${list.length} videos (${(total / 1048576).toFixed(1)} MB) + page, posters and captions: ${items.length} objects`);
  for (const v of list) console.log(`  ${v.slug.padEnd(40)} ${clock(v.seconds)}  ${v.series}`);
  if (DRY) {
    const out = path.join(os.tmpdir(), 'zaptill-review.html'); fs.writeFileSync(out, page(list, dir));
    console.log(`Dry run: nothing sent. The page as built: ${out}`); return;
  }

  const env = readEnv(); const lacking = env ? NEEDED.filter((k) => !env[k]) : NEEDED;
  if (!env || lacking.length) { console.error(env ? `${ENV_FILE} lacks ${lacking.join(', ')}` : `${ENV_FILE} not found`); process.exit(1); }
  const endpoint = env.R2_ENDPOINT.replace(/\/+$/, '');
  const creds = { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY };
  const urlOf = (key) => `${endpoint}/${enc(env.R2_BUCKET)}/${key.split('/').map(enc).join('/')}`;

  let put = 0, same = 0, failed = 0;
  for (const o of items) {
    const body = o.body(); const md5 = crypto.createHash('md5').update(body);
    const md5hex = md5.copy().digest('hex'); const md5b64 = md5.digest('base64'); const url = urlOf(o.key);
    const name = o.key.split('/').pop();
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const head = await fetch(url, { method: 'HEAD', headers: sign({ method: 'HEAD', url, headers: {}, payloadHash: sha256(''), ...creds }) });
        if (head.ok && (head.headers.get('etag') || '').replace(/"/g, '') === md5hex && head.headers.get('content-type') === o.type) { same++; console.log(`same     ${name}`); break; }
        const headers = { 'content-type': o.type, 'cache-control': CACHE, 'content-md5': md5b64 };
        const res = await fetch(url, { method: 'PUT', body, headers: sign({ method: 'PUT', url, headers, payloadHash: sha256(body), ...creds }) });
        if (!res.ok) throw new Error(await why(res));
        put++; console.log(`uploaded ${name} (${(body.length / 1048576).toFixed(1)} MB)`); break;
      } catch (e) {
        if (attempt === 3) { failed++; console.log(`FAILED   ${name}: ${e.message}`); }
        else await new Promise((r) => setTimeout(r, 1500 * attempt));
      }
    }
  }
  console.log(`\nUploaded ${put}, already there ${same}, failed ${failed}.`);
  console.log(`Review link (unlisted; the token is in ${TOKEN_FILE}): ${BASE}${dir}`);
  if (failed) process.exit(1);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
