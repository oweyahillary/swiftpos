# Prompt: set up media.zaptill.co.ke for the training videos (Cloudflare R2 + Vercel DNS)

Give everything below the line to a browser agent that can use the owner's Cloudflare and Vercel dashboards.

---

## Goal
Serve ZapTill's training videos from a Cloudflare R2 bucket at **https://media.zaptill.co.ke**.

## Facts you must work with
- The DNS for `zaptill.co.ke` is on **Vercel** (nameservers ns1/ns2.vercel-dns.com). It **stays there**: do not move
  nameservers, and do not change, delete or re-create any existing DNS record (the live dashboard app depends on them).
- An R2 bucket's own "Custom Domain" feature only works for domains whose DNS is on Cloudflare, so **do not use it**.
  Instead a small **Cloudflare Pages project** sits in front of the bucket, and Vercel DNS gets one CNAME pointing to it.
- The order matters: create and claim the Pages project **before** adding the CNAME in Vercel (a CNAME pointing at an
  unclaimed `*.pages.dev` name could be taken over by someone else).

## Safety rules
- **Never enter payment details.** If Cloudflare asks for a card to enable R2, stop and ask the owner to do it.
- **Never put secrets in chat, notes or files you write.** When a dashboard shows a secret (API token, secret key), stop and
  tell the owner to copy it straight into the file named below on their PC. Account IDs and bucket names are not secret.
- Don't accept new terms or change account, billing or security settings beyond what is listed. Ask if unsure.
- Don't touch the existing Pages project `zaptill` or any Vercel project settings other than the one DNS record below.

## Steps

### A. R2 bucket
1. Cloudflare dashboard → **R2 Object Storage**. If R2 isn't enabled and it asks for a payment method → stop, ask the owner.
2. **Create bucket** → name `zaptill-media` → location **Automatic** → create. Leave **Public access off** (r2.dev URL off).

### B. Upload key for the owner's PC (the upload script uses it)
3. R2 overview → **Manage R2 API Tokens** → **Create API token**:
   - Permissions: **Object Read & Write**
   - Specify bucket(s): **Apply to specific buckets only** → `zaptill-media`
   - TTL: **Forever**
4. On the result page, **stop** and ask the owner to copy these into `C:\Users\USER\.zaptill\r2.env` (create the folder if
   needed), then confirm:
   ```
   R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
   R2_ACCESS_KEY_ID=<Access Key ID>
   R2_SECRET_ACCESS_KEY=<Secret Access Key>
   R2_BUCKET=zaptill-media
   ```
   (The secret is shown once only.)

### C. The Pages project in front of the bucket
5. **Workers & Pages** → **Create** → **Pages** → **Upload assets** (direct upload, not Git) → project name
   **`zaptill-media`**. Upload a folder holding a single `index.html` with this content:
   `<!doctype html><title>ZapTill media</title><p>ZapTill media.</p>` → **Deploy**. (This claims the name; the real code
   is deployed later from the owner's PC.) Note the project's address: `zaptill-media.pages.dev` — if Cloudflare gave a
   different one (e.g. with a suffix because the name was taken), report the exact address and use it below.
6. Project `zaptill-media` → **Settings** → **Bindings** (or **Functions → R2 bucket bindings**) → **Add** → **R2 bucket**:
   variable name **`MEDIA`**, bucket **`zaptill-media`**. Save it for **Production** and for **Preview**.

### D. The subdomain
7. Project `zaptill-media` → **Custom domains** → **Set up a custom domain** → `media.zaptill.co.ke` → continue. Because
   the DNS is elsewhere, Cloudflare asks for a CNAME: note the target it shows (expected `zaptill-media.pages.dev`).
8. Vercel dashboard → **Domains** → `zaptill.co.ke` → **DNS Records** → **Add record**:
   - Type **CNAME**, Name **`media`**, Value **the target from step 7**, TTL default → **Add**.
   Add nothing else; change nothing else.
9. Back in Cloudflare → `zaptill-media` → **Custom domains**: wait until `media.zaptill.co.ke` shows **Active** (the
   certificate can take a few minutes up to an hour; refresh). Then open https://media.zaptill.co.ke — it should show
   "ZapTill media."

### E. Deploy key for the owner's PC (to put the real media code on the project)
10. Cloudflare → **My Profile → API Tokens → Create Token → Create Custom Token**:
    - Name `zaptill-media deploy`
    - Permissions: **Account → Cloudflare Pages → Edit** (nothing else)
    - Account resources: **Include → the owner's account** only
    - No expiry, or one the owner chooses → **Create Token**.
11. **Stop** and ask the owner to copy it into `C:\Users\USER\.zaptill\cloudflare.env`:
    ```
    CLOUDFLARE_API_TOKEN=<the token>
    CLOUDFLARE_ACCOUNT_ID=<account id>
    ```

## Report back (no secrets)
- Bucket created: yes/no; public access off.
- Pages project name and its exact `*.pages.dev` address; binding `MEDIA` → `zaptill-media` on Production and Preview.
- The CNAME added in Vercel (name and value), and that no other record changed.
- Custom domain status (Active or pending) and what https://media.zaptill.co.ke shows.
- The Cloudflare account ID (not secret).
- That the owner has saved `r2.env` and `cloudflare.env` (don't include their contents).
