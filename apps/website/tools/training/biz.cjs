// The business types the training videos are made for, each in its own folder: its lessons (lessons/<BIZ>/), its
// recordings and its videos and guide (docs/training/<BIZ>/). BIZ=hotels|minimarts picks one for capture, render and
// the guide. `extra`: the demo business's data on the till (../till-shots: none = the demo restaurant; shop.js = the demo
// minimart); the Branch server lessons add server.js to it.
const TYPES = {
  hotels: {
    extra: null,
    title: 'ZapTill training videos: hotels and restaurants',
    intro: 'Short videos that show, step by step, how to use ZapTill in a hotel, restaurant or café: at the counter, in the manager screens and on the menu. Every screen is the real ZapTill point of sale, on demo data (Mama Lishe Grill, a demo restaurant). The subtitles explain each step; there is no voice, only quiet background music, so the videos work in a busy hotel.',
    who: '**Cashiers** watch the cashier series in order: open the shift, sell, take M-Pesa and split payments, close the shift. **Managers** watch the cashier and manager series: a manager also checks the cashiers’ shifts, voids and refunds sales, and closes the day. **Whoever keeps the menu** watches the menu series. **A branch with a server** (several POS joined to one office computer) adds the branch server series: there the day is closed for every POS at once with “Close the branch”, which takes the place of Manager 3 (“Close the day”).',
    demo: 'The demo business is a restaurant. A café or a hotel kitchen works the same way; what a restaurant calls the menu, a shop calls its products.',
  },
  minimarts: {
    extra: 'shop.js',
    title: 'ZapTill training videos: minimarts and shops',
    intro: 'Short videos that show, step by step, how to use ZapTill in a minimart, supermarket or shop: at the counter, in the manager screens and on the products. Every screen is the real ZapTill point of sale, on demo data (Kijani Basket, a demo minimart). The subtitles explain each step; there is no voice, only quiet background music, so the videos work in a busy shop.',
    who: '**Cashiers** watch the cashier series in order: open the shift, scan and sell, take M-Pesa and split payments, close the shift. **Managers** watch the cashier and manager series: a manager also checks the cashiers’ shifts, voids and refunds sales, and closes the day. **Whoever keeps the products** watches the products series. **A shop with a server** (several POS joined to one office computer) adds the branch server series: there the day is closed for every POS at once with “Close the branch”, which takes the place of Manager 3 (“Close the day”).',
    demo: 'The demo business is a minimart. A supermarket, hardware or any other shop works the same way; the departments and products are your own.',
  },
};
// SURFACE=web: the same business types on the ZapTill WEB app (the owner's dashboard and the web POS, in a browser),
// filmed by ../web-shots (the real web app; its cloud answered by the demo business). Their own lessons
// (lessons/web/<BIZ>/), recordings and videos and guide (docs/training/web/<BIZ>/).
const WEB = {
  hotels: {
    title: 'ZapTill web training videos: hotels and restaurants',
    intro: 'Short videos that show, step by step, every part of the ZapTill web app for a hotel, restaurant or café: the owner’s dashboard (sales, menu, stock, money, customers and settings, for every branch) and the web POS, both in a web browser. Every screen is the real ZapTill web app, on demo data (Mama Lishe Grill, a demo restaurant with two branches). The subtitles explain each step; there is no voice, only quiet background music.',
    who: '**Owners and managers** start with the dashboard series, then watch the series for the parts they run: the menu, stock, money and reports, customers, and settings. **Cashiers** who sell in the browser watch the web POS series. Every lesson stands on its own: watch the one for the screen you need.',
    demo: 'The demo business is a restaurant with two branches. A café or a hotel kitchen works the same way; what a restaurant calls the menu, a shop calls its products.',
  },
  minimarts: {
    title: 'ZapTill web training videos: minimarts and shops',
    intro: 'Short videos that show, step by step, every part of the ZapTill web app for a minimart, supermarket or shop: the owner’s dashboard (sales, products, stock, money, customers and settings, for every branch) and the web POS, both in a web browser. Every screen is the real ZapTill web app, on demo data (Kijani Basket, a demo minimart with two branches). The subtitles explain each step; there is no voice, only quiet background music.',
    who: '**Owners and managers** start with the dashboard series, then watch the series for the parts they run: products, stock, money and reports, customers, and settings. **Cashiers** who sell in the browser watch the web POS series. Every lesson stands on its own: watch the one for the screen you need.',
    demo: 'The demo business is a minimart with two branches. A supermarket, hardware or any other shop works the same way; the departments and products are your own.',
  },
};
const SURFACE = process.env.SURFACE === 'web' ? 'web' : 'till';
const BIZ = process.env.BIZ;
const SET = SURFACE === 'web' ? WEB : TYPES;
if (!SET[BIZ]) { console.error(`BIZ=${Object.keys(SET).join('|')} needed`); process.exit(1); }
// KEY: the folder of this surface and business type — lessons/<KEY>, <OUT>/<KEY>, docs/training/<KEY>.
const KEY = SURFACE === 'web' ? `web/${BIZ}` : BIZ;
module.exports = { BIZ, B: SET[BIZ], TYPES, WEB, SURFACE, KEY };
