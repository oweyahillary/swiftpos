# Multilingual test checklist (English + Arabic + Kiswahili)

Use a **dev test business** and a **test PC**. The test desktop app talks to the dev server only. Never install it on a
client's PC. Tick each box. When something is wrong, note the screen, the language and a photo or screenshot.

---

## 0. Set up

- [ ] Install the test desktop app on the test PC: `ZapTill Dev-1.1.1.exe` from `apps/desktop/release`. It installs as
      **ZapTill Dev** (amber icon) with its own data folder, separate from a normal ZapTill.
- [ ] On the install screen, the cloud address is **`https://swiftpos-20c2.onrender.com`** (the dev server). The hint
      shows the prod address, so don't keep it.
- [ ] Sign in to the desktop app with the dev test business.
- [ ] Admin portal (dev) → the test business → Features → turn on **Languages (English + a second language)**.
- [ ] In the same place, **Second language** (it appears once the switch is on): choose **Arabic**.
- [ ] Dashboard (swiftpos-three.vercel.app) → Settings → Business → **Languages**:
  - [ ] Second language shows **العربية — Arabic**, "Set by ZapTill support", with no way to change it here
  - [ ] Screens start in: **Arabic**
  - [ ] Receipt: **Both** · Kitchen ticket: **Arabic** · Dispatch ticket: **English**
- [ ] Wait for the desktop to sync (or restart it). A language button appears in the POS header.

## 1. Switched off, nothing changes

- [ ] Turn the admin switch **off**. Dashboard, desktop POS and web POS are all English, and the language button is gone.
- [ ] A receipt prints exactly as it did before this feature.
- [ ] The Languages settings are kept: turn the switch back **on** and your choices are still there.

## 2. Desktop POS screens

- [ ] The POS opens in Arabic and the layout runs right to left (cart and buttons mirrored).
- [ ] Amounts, phone numbers and bill numbers read correctly (not reversed), for example `KES 1,250.00`.
- [ ] One tap on the language button switches this POS to English. Tap again and it's back to Arabic.
- [ ] Restart the app: it keeps the cashier's own choice.
- [ ] **Two cashiers, one POS:** cashier A taps Arabic and locks. Cashier B signs in and taps English, then locks. A signs in
      again: the POS opens in **Arabic**. B again: **English**. Nobody set anything up.
- [ ] The PIN pad (nobody signed in) shows the last language tapped on this POS.
- [ ] Sign in with a PIN, open a shift, make a sale, take cash and print. Every screen on the way is in Arabic.
- [ ] Words fit on their buttons (nothing cut off or overflowing) on your normal screen size.
- [ ] M-Pesa: send a payment prompt (STK, **KES 1 only**). The panel shows words, not codes such as `stkSent`.
- [ ] Void an item and choose a reason. Then check the void report on the dashboard: **the reason shows in English**.
- [ ] Refund an order: the screens are in Arabic, and the report shows the reason in English.
- [ ] Hold and recall an order, open Tables, add a note, move to another table (restaurant).
- [ ] Close the shift. The confirm screen and the shift summary are in Arabic (the printed Z-report stays English; see section 8).
- [ ] Settings → Business → Languages → second language **Kiswahili**. After sync, every screen reads in Kiswahili, left to right.

## 3. Web POS (browser) and the Android Shop POS

- [ ] The Android Shop POS now follows the languages too (before this it always showed English).

- [ ] Open the web POS: the same language button in the header, and the same tests as section 2 (sale, M-Pesa, void, hold, shift).
- [ ] On a phone-sized screen: the cart bar, the category ☰ panel and the "Tap to see the order" bar all show in Arabic and fit.
- [ ] The order history (today's orders) is in Arabic, and amounts and times read correctly.
- [ ] Switching one POS's language doesn't change another POS.

## 4. Printouts on your thermal printer

Do this for **each** printer you have (58 mm and 80 mm if you have both).

- [ ] Settings → printer station → **Test print**. It prints in that station's chosen language(s).
- [ ] Receipt set to **Both**: each label in English with the Arabic under it, and the total printed **once**.
- [ ] Kitchen ticket set to **Arabic**: Arabic letters are joined (not separate letters) and read right to left.
- [ ] Dispatch ticket set to **English**: exactly as before.
- [ ] Bill number, table number, date and phone number are not reversed on the Arabic lines.
- [ ] The business name, header and footer stay as you typed them.
- [ ] "Buy Goods" / "Paybill" stay as M-Pesa names them.
- [ ] Set the receipt to **Arabic** only: the whole receipt is mirrored, with names on the right and amounts on the left.
- [ ] Set every printout to **Kiswahili**: they print as normal printer text.
- [ ] Reprint an old order: it prints in today's chosen language.
- [ ] Print the same receipt from the web POS: it matches the desktop's.
- [ ] Print speed is fine (Arabic is sent as a picture, so it may take a moment longer).
- [ ] Compare the paper with the samples in `docs/multilingual/*.png`.

## 5. Product names in Arabic (needs migration 215, already applied)

- [ ] Dashboard → Products → edit a product: a **Name in Arabic** field appears and is typed right to left. Type a name and save.
- [ ] The same for a category, a set meal, a variant group and option, and an add-on group and option.
- [ ] Desktop POS (after sync): the Arabic name shows on the product grid, the category tabs and the cart, including the chips for chosen options.
- [ ] Switch that POS to English: the English names come back.
- [ ] A product with **no** Arabic name shows its English name (never blank).
- [ ] Receipt and kitchen ticket print the Arabic product names. On **Both**, the Arabic name sits under the English row.
- [ ] Desktop POS → menu workbench and Manage → Categories: type an Arabic name **offline**, reconnect, and it reaches the dashboard.
- [ ] Turn the admin switch off: the Arabic name field disappears, and the names you typed are kept for later.

## 5b. Menus, the menu upload and changing the language (needs migration 216)

- [ ] Dashboard → Products → Menus: add a menu with an Arabic name, and rename one adding its Arabic name.
- [ ] On the POS in Arabic: the menu bar, "All …" and the category panel's menu headings show the Arabic menu names.
      Categories in no menu show "أخرى" (Other).
- [ ] Dashboard → Products → Menu upload → download the template: it has `name_arabic`, `category_arabic`, `menu_arabic`,
      `group_arabic` and `option_arabic` columns.
- [ ] Upload `docs/multilingual/sample-menu-upload-arabic.xlsx`. The result line says how many Arabic names it set.
      The products, categories, menus and choices show in Arabic on the POS.
- [ ] Upload it again: nothing is duplicated, and the options keep their Arabic names.
- [ ] Rename a column to `name_french` and upload: refused before anything is sent ("second language is Arabic, not
      French").
- [ ] Admin portal → Features → the client's line under the switch says "The menu has N names in Arabic".
- [ ] Change **Second language** to **Kiswahili**. You are asked whether to remove the N names. Answer **Cancel**:
      nothing changes.
- [ ] Do it again and answer **OK**: the line about menu names goes. The POS (after sync) shows English names, never
      Arabic names under Kiswahili. Change back to Arabic and type a name again to carry on testing.
- [ ] Set the language to **None** and back to Arabic: no question, and the names are still there.

## 5c. The business's name in Arabic, and the order the names show in (no migration)

Settings → **Branding** → **Your name** (only while a second language is set):

- [ ] Type `اليمن للمندي` in **Business name in Arabic**, click away: "Saved". The preview shows it above the English name.
- [ ] **Show** has five choices. Try each and check the preview:
  - [ ] **Arabic above English** (the default): Arabic, then English
  - [ ] **English above Arabic**: English, then Arabic
  - [ ] **English only** · **Arabic only**: one name
  - [ ] **Logo only**: the logo with no name (with no logo uploaded, both names show)
- [ ] For each choice you test, check the same order on:
  - [ ] Desktop: sign out → the PIN screen under the logo (after the next sync, or restart the app)
  - [ ] Desktop: Manager → Printers → test print the receipt printer (the test print has no logo, so "Logo only" prints
        both names there)
  - [ ] Desktop: a sale's customer receipt. With **Print logo on customer receipts** on and **Logo only**, it prints the
        logo and no name. With the logo switched off, it prints both names.
  - [ ] Web POS (browser) sign-in, and the business's own address (yourname.zaptill…) under the logo. "Logo only" there:
        the logo alone.
  - [ ] The receipt shown on screen after a web sale
- [ ] Kitchen and dispatch tickets do not change: they never carry the business name.
- [ ] Empty the Arabic name with **Arabic only** chosen: a note says to type the name, and every screen shows English.
- [ ] Admin portal: switch Languages off: only the English name shows everywhere (or nothing, with "Logo only" and a logo);
      switch on again: the order is back.
- [ ] Known: the web / Android Bluetooth receipt cannot draw Arabic yet. With **Arabic above English** it prints the
      English name only; with **Arabic only** it prints the English name instead.
- [ ] Logo: upload `C:\swiftpos\client-menus\al-yemen-al-mandi\al-yemen-al-mandi-logo-receipt.png` in Settings → Branding
      and test print: it should print cleanly (black on white).

## 6. Every business type

Run a short sale and print on each type you can set up on dev:

- [ ] Restaurant / café (tables, kitchen ticket)
- [ ] Shop / minimart (barcode scan, weighed item)
- [ ] Petrol station (pump, fuel keypad)
- [ ] Parking (bays, check-out)
- [ ] Hotel (post to room)

## 7. Dashboard and owner phone

- [ ] The sidebar (or the phone's **More** menu) shows **العربية / English**. One tap switches only this user's dashboard.
- [ ] Settings → Business → Languages and Settings → Branding → Your name read in Arabic, right to left.
- [ ] Reports, products and other back-office pages stay English (planned for a later phase).

## 8. Known to be English still (don't log these)

- The printed Z-report (end of day) and the shift report print.
- A few messages: account frozen, outside opening hours, filter summaries, the empty-grid message.
- Messages from the desktop app's background parts (updates, backups).
- The parking lines on the customer display screen.
- The back-office tabs in the web POS menu.
- The desktop's own CSV import has no Arabic name column (use the dashboard's Menu upload).
- Product descriptions.

## 9. For the client's Arabic reviewer

- [ ] The reviewer goes through the POS screens in Arabic and marks any word that reads oddly.
- [ ] The reviewer checks one receipt and one kitchen ticket on paper.
- [ ] Send me the corrections as "screen → current word → better word". I update the word lists in one go.

---

**Send back:** which boxes failed, with a photo or screenshot of each and the language that was on.
