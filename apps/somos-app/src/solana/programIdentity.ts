import { PublicKey } from '@solana/web3.js';
export const DECLARED_PROGRAM_ID = 'uGht7zoeHH25mRhQynGCq1KKBHkAvYWDZGXvjaVCYQb';
export function officialProgramId(configured?: string): PublicKey {
  if (configured?.trim() && configured.trim() !== DECLARED_PROGRAM_ID) {
    throw new Error(`Operações ON-CHAIN bloqueadas: Program ID divergente. SOMOS aceita exclusivamente ${DECLARED_PROGRAM_ID}.`);
  }
  return new PublicKey(DECLARED_PROGRAM_ID);
}
export function assertOfficialProgramId(programId: PublicKey): void {
  officialProgramId(programId.toBase58());
}
