import type { Connection, PublicKey } from '@solana/web3.js';
import { assertDevnetConnection, assertProgramExecutable } from './network';
import { requireProgramId } from './config';
import { decodeAccessPass, getAccountDiscriminator } from './accounts';
import type { UnlockAttemptIdentity } from './anchorClient';
export type RecoveryResult = 'consumed' | 'failed-unused' | 'expired-unused' | 'unresolved';
export function assessRecovery(status: { confirmationStatus?: string | null; err: unknown } | null, used: boolean): RecoveryResult {
  if (!status || status.confirmationStatus !== 'finalized') return 'unresolved';
  if (used) return 'consumed';
  if (status.err) return 'failed-unused';
  return 'unresolved'; // Successful-but-unused contradicts unlock_and_split; never retry blindly.
}
export async function verifyPreviousUnlock(connection: Connection, txSig: string, passPda: PublicKey, holder: PublicKey, attempt?: UnlockAttemptIdentity | null): Promise<RecoveryResult> {
  const programId = requireProgramId();
  await assertDevnetConnection(connection);
  await assertProgramExecutable(connection, programId);
  const finalizedSlot = await connection.getSlot('finalized');
  const height = await connection.getBlockHeight({ commitment: 'finalized', minContextSlot: finalizedSlot });
  const accountResponse = await connection.getAccountInfoAndContext(passPda, { commitment: 'finalized', minContextSlot: finalizedSlot });
  const account = accountResponse.value;
  if (!account || !account.owner.equals(programId)) return 'unresolved';
  const pass = decodeAccessPass(account.data, await getAccountDiscriminator('AccessPass'));
  if (!pass.holderPubkey.equals(holder)) return 'unresolved';
  const statuses = await connection.getSignatureStatuses([txSig], { searchTransactionHistory: true });
  if (statuses.context.slot < accountResponse.context.slot) return 'unresolved';
  const status = statuses.value[0] ?? null;
  if (status) return assessRecovery(status, pass.isUsed);
  // Absence alone is not evidence. Require expiration in finalized banks as well.
  if (!attempt || attempt.txSig !== txSig || !Number.isSafeInteger(attempt.lastValidBlockHeight) || height <= attempt.lastValidBlockHeight) return 'unresolved';
  const validity = await connection.isBlockhashValid(attempt.blockhash, { commitment: 'finalized', minContextSlot: accountResponse.context.slot });
  if (validity.value || validity.context.slot < accountResponse.context.slot) return 'unresolved';
  const finalStatuses = await connection.getSignatureStatuses([txSig], { searchTransactionHistory: true });
  if (finalStatuses.context.slot < validity.context.slot) return 'unresolved';
  const finalStatus = finalStatuses.value[0] ?? null;
  if (finalStatus) return assessRecovery(finalStatus, pass.isUsed);
  return pass.isUsed ? 'consumed' : 'expired-unused';
}
