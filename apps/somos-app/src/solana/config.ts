import { PublicKey } from '@solana/web3.js';

const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env;

export const USE_MOCK = env.VITE_USE_MOCK !== 'false';
export const DECLARED_PROGRAM_ID = 'uGht7zoeHH25mRhQynGCq1KKBHkAvYWDZGXvjaVCYQb';

// This is the identity declared by the Rust contract, not proof of deployment.
const configuredProgramId = env.VITE_PROGRAM_ID?.trim() || DECLARED_PROGRAM_ID;
let parsedProgramId: PublicKey | null = null;
let programIdError: string | null = null;

if (configuredProgramId) {
  try {
    parsedProgramId = new PublicKey(configuredProgramId);
  } catch {
    programIdError = 'VITE_PROGRAM_ID is not a valid Solana address.';
  }
}

export const PROGRAM_ID = parsedProgramId;
export const PROGRAM_ID_CONFIG_ERROR = programIdError;

export function requireProgramId(): PublicKey {
  if (PROGRAM_ID_CONFIG_ERROR) throw new Error(PROGRAM_ID_CONFIG_ERROR);
  if (!PROGRAM_ID) {
    throw new Error('The official SOMOS Program ID is not configured. Set VITE_PROGRAM_ID before using ON-CHAIN mode.');
  }
  if (PROGRAM_ID.equals(new PublicKey('11111111111111111111111111111111'))) {
    throw new Error('The System Program cannot be used as the SOMOS Program ID.');
  }
  return PROGRAM_ID;
}
