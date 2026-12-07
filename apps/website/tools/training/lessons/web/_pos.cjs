// Helpers for the web POS lessons (series "Web POS"): "Open POS" in the sidebar, the branch, the POS's boxes.
const side = (p) => p.getByTestId('dashboard-sidebar');
const openPos = (p) => side(p).getByRole('link', { name: /^Open POS/ });
const branch = (p, name) => p.getByTestId('open-pos-branch').filter({ hasText: name });
// The POS's boxes (payment, shift, cash movement, expense, Z report) are fixed overlays; the last one opened is on top.
// The overlay fills the screen; its first child is the box itself.
const box = (p) => p.locator('.fixed, div[style*="position: fixed"]').filter({ has: p.locator('button'), visible: true }).last().locator(':scope > div').first();
const button = (p, name, exact = true) => p.getByRole('button', { name, exact });
// The demo business per type: its branch, its POS's names.
const B = {
  hotels: { branch: 'Ngong Road', other: 'Westlands', till: 'Ngong Road Web POS' },
  minimarts: { branch: 'Kahawa West', other: 'Githurai', till: 'Kahawa West Web POS' },
};
// The first two steps of a lesson: Open POS in the sidebar, then the branch (the owner has two).
const toPos = (biz, line) => [
  { say: line || 'In the sidebar, click “Open POS”.', at: (p) => openPos(p) },
  { say: `You have two branches, so the POS asks where you are selling. Click “${B[biz].branch}”.`, at: (p) => branch(p, B[biz].branch), wait: 900 },
];
// MinimartPOS's root (apps/dashboard/src/pages/pos/MinimartPOS.tsx, s.root) has no `flex: 1`, so in the POS's body (a flex
// row) it is only as wide as its content and the rest of the screen stays empty. Until that one line is fixed in the app,
// the shop lessons give it the full width (the fix itself); nothing else changes.
const fullWidthShop = async (p) => {
  await p.evaluate(() => {
    const fix = () => {
      const scan = document.querySelector('input[placeholder^="Scan barcode"]'); if (!scan) return;
      let el = scan;
      // up to the shop's root: the child of the POS's full-width body row
      const row = (x) => x && x.style.display === 'flex' && x.style.flexDirection !== 'column' && x.getBoundingClientRect().width >= window.innerWidth - 1;
      while (el.parentElement && !row(el.parentElement)) el = el.parentElement;
      if (el.parentElement && el.style.flex !== '1 1 0%') { el.style.flex = '1 1 0%'; el.style.minWidth = '0'; }
    };
    new MutationObserver(fix).observe(document.body, { childList: true, subtree: true }); fix();
  });
};
// The POS in dark mode (the POS menu's "Dark mode"): the Z report's preview is printed in the page's text colour, which in
// the light mode is dark on its dark box (apps/dashboard/src/pages/pos/ZReportModal.tsx); in dark mode it reads.
const darkPos = async (p) => { await p.evaluate(() => localStorage.setItem('swiftpos_pos_theme', 'dark')); };
module.exports = { side, openPos, branch, box, button, B, toPos, fullWidthShop, darkPos };
