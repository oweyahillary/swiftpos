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
const BIZ = process.env.BIZ;
if (!TYPES[BIZ]) { console.error(`BIZ=${Object.keys(TYPES).join('|')} needed`); process.exit(1); }
module.exports = { BIZ, B: TYPES[BIZ], TYPES };
