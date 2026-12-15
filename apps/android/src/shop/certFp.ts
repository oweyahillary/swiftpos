/**
 * certFp.ts — the SHA-256 fingerprint of a PEM certificate, as 64 lowercase hex (SCOPE-SERVER-HANDOVER
 * Slice E). Computed to equal the branch's cloud-attested value, which the desktop produces as the
 * SHA-256 of the certificate's DER (apps/desktop/src/main/lanTls.ts certFingerprint / certDer via
 * X509Certificate.raw). The WebView has no X509 parser, so this decodes the PEM body directly — the
 * same bytes, because these are canonical single-certificate PEMs minted from their own DER
 * (PinnedTls.pemOf on Android, makeServerIdentity on the desktop).
 *
 * Import-free: uses the platform's Web Crypto (globalThis.crypto.subtle) and base64, both present in the
 * Capacitor WebView (a secure context) and in Node (for the test). Returns null when the text is not a
 * single certificate or the platform has no SubtleCrypto — the caller (shop/serverPresence.ts) then has
 * no candidate/pinned fingerprint and refuses to re-pin, i.e. today's behaviour.
 */
export async function pemFingerprint(pem: string | null | undefined): Promise<string | null> {
  const der = derOfPem(pem);
  const subtle = globalThis.crypto?.subtle;
  if (!der || !subtle) return null;
  try {
    const digest = await subtle.digest('SHA-256', der);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

/** The DER bytes of a single PEM certificate (as an ArrayBuffer), or null when the text is not one. */
function derOfPem(pem: string | null | undefined): ArrayBuffer | null {
  if (typeof pem !== 'string') return null;
  const m = pem.match(/-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/);
  if (!m) return null;
  const b64 = m[1].replace(/[^A-Za-z0-9+/=]/g, '');
  if (!b64) return null;
  try {
    const bin = atob(b64);
    const buf = new ArrayBuffer(bin.length);
    const out = new Uint8Array(buf);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return buf;
  } catch {
    return null;
  }
}
