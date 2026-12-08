# 04 · Instagram 3-tile grid banner

**What:** one wide "every-business" design sliced into three 1080×1080 squares. Posted as a row, the **top of your IG grid reads as one banner**; each tile also stands alone.

**Files (left → middle → right of the banner)**
- `zaptill-ig-grid-1-left.png` — logo + "One POS for every Kenyan business."
- `zaptill-ig-grid-2-mid.png` — the colourful business-type chips.
- `zaptill-ig-grid-3-right.png` — features + "Book a free demo" + handle.
- `-hd` versions — 2×, keep as backups.

## ⚠️ POSTING ORDER (this is the important bit)
Instagram puts your **newest** post at the **top-left**, so post the tiles in **reverse** so the row reads left→middle→right:

1. Post **`zaptill-ig-grid-3-right.png` FIRST**
2. then **`zaptill-ig-grid-2-mid.png`**
3. then **`zaptill-ig-grid-1-left.png` LAST**

Post all three back-to-back (within a few minutes) so nothing lands between them.

## Captions (one per tile)
- **`1-left` (main caption):** the full "One POS for every Kenyan business — now live" caption — see `docs/marketing/social/launch-kit.md` (Grid-banner section).
- **`2-mid`:** `Built for every kind of Kenyan business ⚡ #ZapTill #POSKenya #MpesaPayments`
- **`3-right`:** `M-Pesa · offline · one screen. Book a free demo 👉 zaptill.co.ke #ZapTill #POSKenya`

## Upkeep
The banner row stays aligned only while later posts come in **multiples of 3**. Post 1 or 2 normal posts after it and the row splits. If that's too fiddly, use the single square banner (folder 03) and pin it instead — zero maintenance.

**To re-render:** source is `docs/marketing/posters/grid-banner.html`; run `node _render-grid.cjs` in that folder.
