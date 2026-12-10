/**
 * nodeCertAdopt.ts — SCOPE-SERVER-HANDOVER Slice B: should a till re-pin a branch server that is
 * presenting a NEW certificate?  (PURE, no I/O.)
 *
 * Today a till follows its server to a new ADDRESS only when the certificate is the SAME one it
 * pinned (nodeFollow.ts / A501); a server with a new certificate is refused until a human re-pins.
 * After a failover the promoted machine presents a FRESH certificate, so that refusal is exactly
 * the friction this slice removes — but only when the cloud VOUCHES for the new certificate.
 *
 * The decision is one small function over three fingerprints (each the SHA-256 of a certificate's
 * DER, or null):
 *   - candidateFp — the certificate the heard server actually hands out now;
 *   - pinnedFp    — the certificate this till currently trusts;
 *   - cloudFp     — the branch's cloud-attested server certificate (null if the cloud could not be
 *                   reached, or nothing is attested yet).
 *
 * It can only ever: keep the current pin, ADOPT the new certificate (because the cloud attests it),
 * or REFUSE. With the cloud unreachable (cloudFp null) it refuses — a bug here can never silently
 * trust a wrong certificate, and can never lock a branch out worse than today.
 */
export type CertAdoption = 'keep' | 'adopt' | 'refuse';

export function decideCertAdoption(a: { candidateFp: string | null; pinnedFp: string | null; cloudFp: string | null }): CertAdoption {
  const { candidateFp, pinnedFp, cloudFp } = a;
  if (!candidateFp || !pinnedFp) return 'refuse';                      // can't reason without both certificates
  if (candidateFp === pinnedFp) return 'keep';                         // the same certificate — A501 follows the address, no re-pin
  if (!cloudFp) return 'refuse';                                       // cloud unreachable / nothing attested → today's behaviour
  if (candidateFp === cloudFp && cloudFp !== pinnedFp) return 'adopt'; // the cloud vouches for this new certificate
  return 'refuse';                                                     // candidate does not match the attested fingerprint → never trust
}
