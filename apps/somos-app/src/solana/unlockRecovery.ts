import type { Connection, PublicKey } from '@solana/web3.js';
import { assertDevnetConnection, assertProgramExecutable } from './network';
import { requireProgramId } from './config';
import { decodeAccessPass, getAccountDiscriminator } from './accounts';
export type RecoveryResult = 'consumed' | 'failed-unused' | 'unresolved';
export function assessRecovery(status: { confirmationStatus?: string | null; err: unknown } | null, used: boolean): RecoveryResult {
  if (!status || status.confirmationStatus !== 'finalized') return 'unresolved';
  if (used) return 'consumed';
  if (status.err) return 'failed-unused';
  return 'unresolved'; // Successful-but-unused contradicts unlock_and_split; never retry blindly.
}
export async function verifyPreviousUnlock(connection: Connection, txSig: string, passPda: PublicKey, holder: PublicKey): Promise<RecoveryResult> {
  const programId = requireProgramId();
  await assertDevnetConnection(connection);
  await assertProgramExecutable(connection, programId);
  const statuses = await connection.getSignatureStatuses([txSig], { searchTransactionHistory: true });
  const account = await connection.getAccountInfo(passPda, 'finalized');
  if (!account || !account.owner.equals(programId)) return 'unresolved';
  const pass = decodeAccessPass(account.data, await getAccountDiscriminator('AccessPass'));
  if (!pass.holderPubkey.equals(holder)) return 'unresolved';
  return assessRecovery(statuses.value[0] ?? null, pass.isUsed);
}
