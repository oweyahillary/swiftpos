// A contact sheet of a recorded lesson, to check it before rendering: every step's frame, its target box in red and its
// number.   node sheet.cjs <lesson dir> [out.png]
const path = require('path');
const sharp = require(path.resolve(__dirname, '../../node_modules/sharp'));
const dir = process.argv[2]; const out = process.argv[3] || path.join(dir, '_sheet.png');
const L = require(path.resolve(dir, 'lesson.json'));
const W = 640, H = 400, COLS = 3, K = W / 1280;
(async () => {
  const tiles = await Promise.all(L.steps.map(async (s, i) => {
    const box = s.box ? `<rect x="${s.box.x * K}" y="${s.box.y * K}" width="${s.box.w * K}" height="${s.box.h * K}" fill="none" stroke="red" stroke-width="3"/>` : '';
    const svg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${box}<rect width="44" height="30" fill="red"/><text x="8" y="22" font-size="20" font-family="Arial" fill="#fff">${i + 1}</text></svg>`);
    const img = await sharp(path.join(dir, s.file)).resize(W, H).composite([{ input: svg }]).png().toBuffer();
    return { input: img, left: (i % COLS) * (W + 6), top: Math.floor(i / COLS) * (H + 6) };
  }));
  const rows = Math.ceil(L.steps.length / COLS);
  await sharp({ create: { width: COLS * (W + 6), height: rows * (H + 6), channels: 3, background: '#fff' } }).composite(tiles).png().toFile(out);
  L.steps.forEach((s, i) => console.log(i + 1, s.act, s.box ? 'box' : '-', s.say));
})();
