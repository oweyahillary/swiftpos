# ZapTill Instagram Reels

Five vertical reels (1080 × 1920, 30 fps, H.264 + silent AAC), made from the real ZapTill point of sale running on
**fictional** demo businesses: Kijani Basket, Mama Lishe Grill and Kifaru Fuel & Mart. Each reel opens on a hook line
that stays on screen the whole time, because most people watch muted. Numbered captions show each step, and the
reel ends on a card with the WhatsApp number.

| File | Length | What it shows |
|---|---|---|
| `overview.mp4` | ~22 s | The overview: a minimart sale, a restaurant order to the kitchen, the owner's phone |
| `shop.mp4` | ~15 s | Kijani Basket: scan, weigh beef (0.640 kg), M-Pesa, the receipt with the logo |
| `restaurant.mp4` | ~15 s | Mama Lishe Grill: Table 4, Spicy on each dish, sent to the kitchen, the kitchen ticket |
| `petrol-station.mp4` | ~13 s | Kifaru Fuel & Mart: KES 2,000 of diesel plus shop items on one sale, the receipt with litres |
| `owner-phone.mp4` | ~14 s | The owner's phone: the day's numbers, the Do this next cards, every branch side by side |

Each reel has a matching `<name>-cover.jpg` to use as its cover. The cover's middle 1080 × 1350 is what the profile
grid shows, and the hook sits inside it.

## Posting

1. Instagram app → **+** → **Reel** → choose the `.mp4`.
2. **Add music**: pick a trending, upbeat track, quiet in the mix. The file has no sound, so the music is yours to choose.
3. **Edit cover** → **Add from camera roll** → the matching `-cover.jpg`. Turn on "Show on profile grid".
4. Paste the caption below. Under "Advanced settings", turn on "Upload at highest quality".
5. Post in this order, about two a week: `overview` first, then `shop`, `restaurant`, `petrol-station`, `owner-phone`. Pin `overview` to the profile.

## Captions (ready to paste)

**overview.mp4**
> One point of sale for every kind of business. A minimart weighs the beef and takes M-Pesa. A restaurant sends Table 4
> straight to the kitchen. The owner sees the whole day on their phone.
> Works with the internet off, too.
> WhatsApp 0717 675 635 for a demo. 🇰🇪
>
> #ZapTill #POSKenya #PointOfSale #NairobiBusiness #MPesa #SmallBusinessKenya #KenyanBusiness

**shop.mp4**
> Scan. Weigh. M-Pesa. Done. ✅
> Barcodes scan, loose items are weighed on the keypad and priced for you, and the receipt prints with your shop's logo
> and Buy Goods number.
> WhatsApp 0717 675 635 for a demo.
>
> #ZapTill #MinimartKenya #SupermarketKenya #POSKenya #MPesa #RetailKenya #ShopOwner

**restaurant.mp4**
> From the table to the kitchen in one tap. 🔥
> Spicy goes on the dish's own line, so the kitchen gets it right. The drinks stay off the kitchen ticket.
> WhatsApp 0717 675 635 for a demo.
>
> #ZapTill #RestaurantKenya #NairobiFood #RestaurantPOS #NyamaChoma #KitchenTicket #POSKenya

**petrol-station.mp4**
> Fuel and the shop on one receipt. ⛽
> Pick the pump, type the shillings, and ZapTill works out the litres. Scan the oil and the water onto the same sale,
> paid by M-Pesa.
> WhatsApp 0717 675 635 for a demo.
>
> #ZapTill #PetrolStationKenya #Forecourt #FuelStation #POSKenya #MPesa #KenyaBusiness

**owner-phone.mp4**
> Your business, on your phone. 📱
> The day's sales, the top sellers, and whose drawer was short, every evening. Then Analytics tells you what to do
> next, and shows every branch side by side.
> WhatsApp 0717 675 635 for a demo.
>
> #ZapTill #BusinessOwnerKenya #RunYourBusiness #MultiBranch #POSKenya #SmallBusinessKenya

The businesses in the reels are made up: each reel shows a "Demo business: fictional" badge. No prices are quoted.
Every claim matches the website's own copy.

## Making them again

From `apps/website`, with the till harness running (see `tools/till-shots/README.md`):

```
# 1. Capture the point-of-sale states (into tools/video/states, git-ignored)
cd tools/till-shots
CLIP=../video/states DPR=2 EXTRA=shop.js node run.cjs '{"shiftOpen":true}' - clip-shop.cjs
CLIP=../video/states DPR=2 node run.cjs '{"shiftOpen":true}' - clip-grill.cjs
CLIP=../video/states DPR=2 EXTRA=petrol.js FUEL=sale node run.cjs '{"shiftOpen":true}' - clip-fuel.cjs
# 2. Capture the slips and the phone summary from the running site (npm run dev)
cd ../video && STATES=$PWD/states node capture-site.cjs
# 3. Render: all five, or name some; --still <name> <seconds> renders one frame to check a layout
STATES=$PWD/states node render-social.cjs        # scene names: reel shop grill fuel owner
```

To change a hook line or the end card, edit `HOOKS` / `CARD` in `apps/website/tools/video/render-social.cjs`. The
scenes and step captions are in `specs.cjs`, shared with the website's 16:9 clips.
