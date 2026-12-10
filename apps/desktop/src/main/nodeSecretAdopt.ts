/**
 * nodeSecretAdopt.ts — SCOPE-SERVER-HANDOVER Slice C: should a branch server adopt the branch LAN
 * access code the cloud already holds?  (PURE, no I/O.)
 *
 * The branch's shared /node/* access code (X-Node-Secret) is a cloud-held, establish-once branch
 * fact. When a server starts it POSTs its own local code and the cloud answers with the branch's
 * CANONICAL code (its own, if the branch had none and it just established it; or the one established
 * earlier, if a different machine was the first server). This function decides what to do with that
 * answer, over two codes:
 *   - canonical — the code the cloud says is the branch's (null if the cloud could not be reached or
 *                 answered nothing);
 *   - local     — the code this server currently holds and serves /node/* with.
 *
 * It can only ever: ADOPT the cloud's code (a promotion / replacement server converges on the code
 * the tills already hold), KEEP the local code (already in step, or nothing to adopt), or IGNORE
 * (no cloud answer → today's behaviour: the server keeps minting/serving its own code). A bug here
 * can never change a code out from under peers except toward the branch's own canonical one.
 */
export type SecretAdoption = 'adopt' | 'keep' | 'ignore';

export function decideSecretAdoption(a: { canonical: string | null; local: string | null }): SecretAdoption {
  const { canonical, local } = a;
  if (!canonical) return 'ignore';        // cloud unreachable / nothing established → keep today's behaviour
  if (canonical === local) return 'keep'; // already serving the branch's canonical code
  return 'adopt';                         // converge on the code the branch (and its tills) already hold
}
