import { officialProgramId } from './programIdentity';
import { PublicKey } from '@solana/web3.js';

const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env;

export const USE_MOCK = env.VITE_USE_MOCK !== 'false';
export { DECLARED_PROGRAM_ID } from './programIdentity';
let parsedProgramId: PublicKey | null = null;
let programIdError: string | null = null;
try { parsedProgramId = officialProgramId(env.VITE_PROGRAM_ID); }
catch (error) { programIdError = error instanceof Error ? error.message : 'Invalid SOMOS Program ID.'; }
export const PROGRAM_ID = parsedProgramId;
export const PROGRAM_ID_CONFIG_ERROR = programIdError;
export function requireProgramId(): PublicKey {
  if (PROGRAM_ID_CONFIG_ERROR) throw new Error(PROGRAM_ID_CONFIG_ERROR);
  if (!PROGRAM_ID) throw new Error('Official SOMOS Program ID unavailable.');
  return PROGRAM_ID;
}
