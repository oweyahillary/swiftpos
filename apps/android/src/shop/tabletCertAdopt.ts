/**
 * tabletCertAdopt.ts — SCOPE-SERVER-HANDOVER Slice E: should a Shop POS re-pin its branch server when
 * that server starts presenting a NEW certificate?  (PURE, no I/O.)
 *
 * A Shop POS pins the branch server's certificate in its Keystore 'branch.server' link
 * (shop/branchServer.ts). After a handover the PROMOTED machine presents a FRESH certificate, so that
 * pin goes stale: the tablet can no longer reach its own server (the TLS handshake fails), the LAN scan
 * sees a certificate that is not the one it pinned, and serverPresenceCore classifies its own branch's
 * server as a FOREIGN one — server printing falls back to direct and never recovers until a technician
 * re-joins. This slice removes that, but ONLY when the cloud VOUCHES for the new certificate. It is the
 * desktop peer's decision (apps/desktop/src/main/nodeCertAdopt.ts), mirrored for the tablet.
 *
 * The decision is one small function over three fingerprints (each the SHA-256 of a certificate's DER
 * as 64 lowercase hex — see shop/certFp.ts — or null):
 *   - candidateFp — the certificate the heard server actually hands out now;
 *   - pinnedFp    — the certificate this POS currently trusts;
 *   - cloudFp     — the branch's cloud-attested server certificate (null if the cloud could not be
 *                   reached, or nothing is attested yet).
 *
 * It can only ever keep the current pin, ADOPT the new certificate (because the cloud attests it), or
 * REFUSE. With the cloud unreachable (cloudFp null) it refuses — a bug here can never silently trust a
 * wrong certificate, and can never strand the tablet worse than today (a technician re-joins).
 */
export type CertAdoption = 'keep' | 'adopt' | 'refuse';

export function decideTabletCertAdoption(a: { candidateFp: string | null; pinnedFp: string | null; cloudFp: string | null }): CertAdoption {
  const { candidateFp, pinnedFp, cloudFp } = a;
  if (!candidateFp || !pinnedFp) return 'refuse';                      // can't reason without both certificates
  if (candidateFp === pinnedFp) return 'keep';                         // the same certificate — presence follows the address, no re-pin
  if (!cloudFp) return 'refuse';                                       // cloud unreachable / nothing attested → today's behaviour
  if (candidateFp === cloudFp && cloudFp !== pinnedFp) return 'adopt'; // the cloud vouches for this new certificate
  return 'refuse';                                                     // candidate does not match the attested fingerprint → never trust
}

/**
 * The first heard server whose certificate the cloud attests for this branch — the one to re-pin to — or
 * null when none qualifies (so the tablet stays away_foreign, as today). Pure over the heard servers'
 * fingerprints; the IO layer (shop/serverPresence.ts) performs the actual re-pin.
 */
export function chooseAdoptableServer<T extends { fp?: string | null }>(heard: readonly T[], pinnedFp: string | null, cloudFp: string | null): T | null {
  for (const h of heard) {
    if (decideTabletCertAdoption({ candidateFp: h.fp ?? null, pinnedFp, cloudFp }) === 'adopt') return h;
  }
  return null;
}
