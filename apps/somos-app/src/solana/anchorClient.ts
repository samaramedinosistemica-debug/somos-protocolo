import { readVerifiedPass, getPassStatus } from './accounts';
import { utils } from '@coral-xyz/anchor';
import { Buffer } from 'buffer';
import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import type { AnchorWallet } from '@solana/wallet-adapter-react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import idl from './idl.json';
import { PROGRAM_ID, USE_MOCK, requireProgramId } from './config';
import {
  assertDevnetConnection,
  assertProgramExecutable,
  getSolscanTransactionUrl,
  readChainTime,
} from './network';
import { solToLamports, passValidity, estimateSplitLamports, validateBasisPointSplit, type BasisPointSplit, parseSolanaAddress } from './validation';

export { PROGRAM_ID, USE_MOCK } from './config';

const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env;
const MOCK_TX_ID = 'MOCK-NO-ON-CHAIN-TRANSACTION';

export const supabase: SupabaseClient | null =
  env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY
    ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY)
    : null;

export type SplitConfig = BasisPointSplit;

export interface AccessLogEvent {
  id: string;
  device_id: string;
  space_name: string;
  holder: string;
  tx_sig: string;
  solscan_url: string | null;
  amount_sol: number | null;
  estimated_lamports?: { provider: string; owner: string; treasury: string };
  accounting_source?: 'estimate-not-payment-proof';
  split: {
    provider: number;
    owner: number;
    treasury: number;
  } | null;
  timestamp: number;
}

export interface TransactionResult {
  txSig: string;
  solscanUrl: string | null;
}

export const getSolscanUrl = (txSig: string): string => getSolscanTransactionUrl(txSig);

export interface UnlockAttemptIdentity {
  txSig: string;
  blockhash: string;
  lastValidBlockHeight: number;
}
export type UnlockLifecycleEvent =
  | { kind: 'wallet-rejected' | 'not-sent' }
  | { kind: 'signed' | 'sent' | 'unknown'; attempt: UnlockAttemptIdentity };
// Only unlock_and_split publishes here; existing mobile callbacks remain unchanged.
const unlockLifecycleListeners = new Set<(event: UnlockLifecycleEvent) => void>();
export function observeUnlockLifecycle(listener: (event: UnlockLifecycleEvent) => void): () => void {
  unlockLifecycleListeners.add(listener);
  return () => { unlockLifecycleListeners.delete(listener); };
}
function publishUnlockLifecycle(event: UnlockLifecycleEvent): void {
  for (const listener of unlockLifecycleListeners) listener(event);
}

export async function waitForTransactionResponse<T>(response: Promise<T>, timeoutMs = 30_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([response, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Timeout RPC: resultado desconhecido; verifique a solicitação anterior sem reenviar.')), timeoutMs);
    })]);
  } finally { if (timer) clearTimeout(timer); }
}

function validateContractString(value: string, label: string): void {
  const length = new TextEncoder().encode(value).length;
  if (length === 0 || length > 32) {
    throw new Error(`${label} must contain between 1 and 32 UTF-8 bytes.`);
  }
}

// =========================
// BORSH & ANCHOR HELPERS (WEB3.JS PURO)
// =========================

async function getAnchorDiscriminator(instructionName: string): Promise<Uint8Array> {
  const preimage = new TextEncoder().encode(`global:${instructionName}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', preimage);
  return new Uint8Array(hashBuffer).slice(0, 8);
}

export async function getInstructionDiscriminator(idlInstructionName: string): Promise<Uint8Array> {
  const instruction = idl.instructions.find((item) => item.name === idlInstructionName);
  if (!instruction) throw new Error(`Instruction ${idlInstructionName} is missing from the official IDL.`);
  const rustName = idlInstructionName.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
  return getAnchorDiscriminator(rustName);
}

function encodeString(str: string): Uint8Array {
  const bytes = new TextEncoder().encode(str);
  const out = new Uint8Array(4 + bytes.length);
  new DataView(out.buffer).setUint32(0, bytes.length, true);
  out.set(bytes, 4);
  return out;
}

function encodeU16(val: number): Uint8Array {
  const out = new Uint8Array(2);
  new DataView(out.buffer).setUint16(0, val, true);
  return out;
}

function encodeU64(val: bigint): Uint8Array {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, val, true);
  return out;
}

function encodeI64(val: bigint): Uint8Array {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigInt64(0, val, true);
  return out;
}

function encodeBool(val: boolean): Uint8Array {
  return new Uint8Array([val ? 1 : 0]);
}

function concatBytes(chunks: Uint8Array[]): Buffer {
  const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return Buffer.from(result);
}

export async function sendAndConfirmInstruction(
  connection: Connection,
  wallet: AnchorWallet,
  instruction: TransactionInstruction,
  onTransactionSent?: (txSig: string) => void,
  onTransactionPrepared?: () => void,
  onLifecycle?: (event: UnlockLifecycleEvent) => void
): Promise<string> {
  await assertDevnetConnection(connection);
  await assertProgramExecutable(connection, instruction.programId);

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({
    feePayer: wallet.publicKey,
    recentBlockhash: blockhash,
  }).add(instruction);

  onTransactionPrepared?.();
  let signedTx: Transaction;
  try {
    signedTx = await wallet.signTransaction(tx);
  } catch (error) {
    const rejected = (error instanceof Error && /reject|cancel|declin/i.test(error.message)) ||
      (typeof error === 'object' && error !== null && 'code' in error && error.code === 4001);
    onLifecycle?.({ kind: rejected ? 'wallet-rejected' : 'not-sent' });
    throw error;
  }
  let bytes: Buffer;
  let attempt: UnlockAttemptIdentity;
  try {
    bytes = signedTx.serialize();
    if (!signedTx.signature) throw new Error('Missing signed transaction identity.');
    if (signedTx.recentBlockhash !== blockhash) throw new Error('Wallet changed the transaction blockhash.');
    attempt = { txSig: utils.bytes.bs58.encode(signedTx.signature), blockhash, lastValidBlockHeight };
  } catch (error) {
    onLifecycle?.({ kind: 'not-sent' });
    throw error;
  }
  onLifecycle?.({ kind: 'signed', attempt });
  let txSig: string;
  try {
    txSig = await waitForTransactionResponse(connection.sendRawTransaction(bytes, { skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 0 }));
    if (txSig !== attempt.txSig) throw new Error('RPC returned a different transaction signature.');
  } catch (error) {
    // A failed response cannot prove acceptance or rejection. Never label it as sent.
    onLifecycle?.({ kind: 'unknown', attempt });
    throw error;
  }
  onLifecycle?.({ kind: 'sent', attempt });
  onTransactionSent?.(txSig);

  const confirmation = await waitForTransactionResponse(connection.confirmTransaction(
    { signature: txSig, blockhash, lastValidBlockHeight },
    'confirmed'
  ));
  if (confirmation.value.err) {
    throw new Error(`Solana transaction ${txSig} failed during confirmation.`);
  }

  return txSig;
}

export const deriveSpacePda = (ownerPubkey: PublicKey, spaceId: string): PublicKey => {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from('space'), ownerPubkey.toBytes(), Buffer.from(spaceId)],
    requireProgramId()
  );
  return pda;
};

export const derivePassPda = (spacePda: PublicKey, passId: string): PublicKey => {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from('pass'), spacePda.toBytes(), Buffer.from(passId)],
    requireProgramId()
  );
  return pda;
};

// =========================
// INSTRUÇÕES ON-CHAIN
// =========================

export async function createSpaceOnChain(params: {
  connection: Connection;
  wallet: AnchorWallet | undefined;
  spaceId: string;
  deviceId: string;
  priceSol: string | number;
  providerPubkey: string;
  treasuryPubkey: string;
  split: SplitConfig;
}): Promise<{ txSig: string; solscanUrl: string | null; spacePda: string }> {
  const { connection, wallet, spaceId, deviceId, priceSol, providerPubkey, treasuryPubkey, split } =
    params;

  validateBasisPointSplit(split);
  validateContractString(spaceId, 'Space ID');
  validateContractString(deviceId, 'Device ID');
  const priceLamports = solToLamports(priceSol);
  estimateSplitLamports(priceLamports, split);
  const resolvedProvider = parseSolanaAddress(providerPubkey, 'Provider wallet');
  const resolvedTreasury = parseSolanaAddress(treasuryPubkey, 'Treasury wallet');

  if (USE_MOCK) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    return { txSig: MOCK_TX_ID, solscanUrl: null, spacePda: 'MOCK-SPACE-NOT-ON-CHAIN' };
  }

  if (!wallet) throw new Error('Connect your Phantom/Solflare wallet on Devnet first.');
  const spacePda = deriveSpacePda(wallet.publicKey, spaceId);
  const discriminator = await getInstructionDiscriminator('createSpace');
  const data = concatBytes([
    discriminator,
    encodeString(spaceId),
    encodeString(deviceId),
    encodeU64(priceLamports),
    encodeU16(split.providerBps),
    encodeU16(split.ownerBps),
    encodeU16(split.treasuryBps),
  ]);

  const ix = new TransactionInstruction({
    programId: requireProgramId(),
    keys: [
      { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
      { pubkey: spacePda, isSigner: false, isWritable: true },
      { pubkey: resolvedProvider, isSigner: false, isWritable: false },
      { pubkey: resolvedTreasury, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });

  const txSig = await sendAndConfirmInstruction(connection, wallet, ix);
  return { txSig, solscanUrl: getSolscanUrl(txSig), spacePda: spacePda.toBase58() };
}

export async function mintPassOnChain(params: {
  connection: Connection;
  wallet: AnchorWallet | undefined;
  spaceId: string;
  passId: string;
  holderPubkey?: string;
  durationSeconds?: number;
  transferable?: boolean;
}): Promise<{ txSig: string; solscanUrl: string | null; passPda: string }> {
  const {
    connection,
    wallet,
    spaceId,
    passId,
    holderPubkey,
    durationSeconds = 3600,
    transferable = true,
  } = params;

  if (!wallet) throw new Error('Connect your wallet on Devnet first.');
  if (!Number.isSafeInteger(durationSeconds) || durationSeconds <= 0) {
    throw new Error('Pass duration must be a positive whole number of seconds.');
  }
  validateContractString(spaceId, 'Space ID');
  validateContractString(passId, 'Pass ID');
  const holder = holderPubkey ? parseSolanaAddress(holderPubkey, 'Pass holder wallet') : wallet.publicKey;
  const spacePda = deriveSpacePda(wallet.publicKey, spaceId);
  const passPda = derivePassPda(spacePda, passId);

  if (USE_MOCK) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    return { txSig: MOCK_TX_ID, solscanUrl: null, passPda: 'MOCK-PASS-NOT-ON-CHAIN' };
  }

  await assertDevnetConnection(connection);
  const validity = passValidity(await readChainTime(connection), durationSeconds);
  const validFrom = BigInt(validity.from);
  const validUntil = BigInt(validity.until);
  const discriminator = await getInstructionDiscriminator('mintPass');
  const data = concatBytes([
    discriminator,
    encodeString(passId),
    encodeI64(validFrom),
    encodeI64(validUntil),
    encodeBool(transferable),
  ]);

  const ix = new TransactionInstruction({
    programId: requireProgramId(),
    keys: [
      { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
      { pubkey: spacePda, isSigner: false, isWritable: false },
      { pubkey: wallet.publicKey, isSigner: false, isWritable: false },
      { pubkey: holder, isSigner: false, isWritable: false },
      { pubkey: passPda, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });

  const txSig = await sendAndConfirmInstruction(connection, wallet, ix);
  return { txSig, solscanUrl: getSolscanUrl(txSig), passPda: passPda.toBase58() };
}

export function buildTransferPassInstruction(params: {
  holder: PublicKey;
  newHolder: PublicKey;
  passPda: PublicKey;
  discriminator: Uint8Array;
}): TransactionInstruction {
  return new TransactionInstruction({
    programId: requireProgramId(),
    keys: [
      { pubkey: params.holder, isSigner: true, isWritable: false },
      { pubkey: params.newHolder, isSigner: false, isWritable: false },
      { pubkey: params.passPda, isSigner: false, isWritable: true },
    ],
    data: Buffer.from(params.discriminator),
  });
}

export function validateTransferRecipient(holder: PublicKey, recipient: string): PublicKey {
  const newHolder = parseSolanaAddress(recipient, 'Recipient wallet');
  if (newHolder.equals(holder)) {
    throw new Error('Recipient wallet must be different from the connected holder wallet.');
  }
  return newHolder;
}

export async function transferPassOnChain(params: {
  connection: Connection;
  wallet: AnchorWallet | undefined;
  passPda: PublicKey;
  newHolder: string;
  onTransactionSent?: (txSig: string) => void;
}): Promise<{ txSig: string; solscanUrl: string }> {
  if (USE_MOCK) {
    throw new Error('P2P transfer is unavailable in MOCK mode because no real pass or transaction exists.');
  }
  if (!params.wallet) throw new Error('Connect the wallet that currently holds this pass.');
  const newHolder = validateTransferRecipient(params.wallet.publicKey, params.newHolder);
  const currentPass = await readVerifiedPass(params.connection, params.passPda);
  const chainTime = await readChainTime(params.connection);
  if (!currentPass.holderPubkey.equals(params.wallet.publicKey) || currentPass.isUsed || !currentPass.transferable || chainTime > currentPass.validUntil) throw new Error('Transferência bloqueada: titular, consumo, validade ou permissão do passe mudou na blockchain.');

  const discriminator = await getInstructionDiscriminator('transferPass');
  const ix = buildTransferPassInstruction({
    holder: params.wallet.publicKey,
    newHolder,
    passPda: params.passPda,
    discriminator,
  });
  const txSig = await sendAndConfirmInstruction(
    params.connection,
    params.wallet,
    ix,
    params.onTransactionSent
  );
  return { txSig, solscanUrl: getSolscanUrl(txSig) };
}

export async function unlockAndSplitOnChain(params: {
  connection: Connection;
  wallet: AnchorWallet | undefined;
  spacePda?: PublicKey;
  passPda?: PublicKey;
  providerPubkey?: PublicKey;
  ownerPubkey?: PublicKey;
  treasuryPubkey?: PublicKey;
  deviceId: string;
  spaceName: string;
  amountSol: number;
  amountLamports?: bigint;
  onTransactionPrepared?: () => void;
  split: SplitConfig;
  onTransactionSent?: (txSig: string) => void;
}): Promise<AccessLogEvent> {
  const {
    connection,
    wallet,
    spacePda,
    passPda,
    providerPubkey,
    ownerPubkey,
    treasuryPubkey,
    deviceId,
    spaceName,
    amountSol,
    split,
    onTransactionSent,
    onTransactionPrepared,
  } = params;

  const exactAmount = params.amountLamports ?? solToLamports(amountSol);
  const estimates = estimateSplitLamports(exactAmount, split);
  const holderStr = wallet?.publicKey.toBase58() || 'MOCK-NO-CONNECTED-WALLET';

  if (USE_MOCK) {
    await new Promise((resolve) => setTimeout(resolve, 900));
    return {
      id: `mock-${crypto.randomUUID()}`,
      device_id: deviceId,
      space_name: `MOCK — ${spaceName}`,
      holder: holderStr,
      tx_sig: MOCK_TX_ID,
      solscan_url: null,
      amount_sol: amountSol,
      split: { provider: Number(estimates.provider) / 1e9, owner: Number(estimates.owner) / 1e9, treasury: Number(estimates.treasury) / 1e9 },
      timestamp: Math.floor(Date.now() / 1000),
    };
  }

  if (!wallet) throw new Error('Connect the Solana wallet that holds this pass.');
  if (!spacePda || !passPda || !providerPubkey || !ownerPubkey || !treasuryPubkey) {
    throw new Error('The real AccessPass and SpaceConfig accounts are required for unlock_and_split.');
  }

  const currentPass = await readVerifiedPass(connection, passPda);
  const chainTime = await readChainTime(connection);
  if (!currentPass.holderPubkey.equals(wallet.publicKey) || !currentPass.spacePubkey.equals(spacePda) || getPassStatus(currentPass, chainTime) !== 'active') throw new Error('Desbloqueio bloqueado: passe consumido, fora da validade UTC ou titular/espaço divergente. Nenhuma nova transação será assinada.');
  const discriminator = await getInstructionDiscriminator('unlockAndSplit');
  const ix = new TransactionInstruction({
    programId: requireProgramId(),
    keys: [
      { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
      { pubkey: spacePda, isSigner: false, isWritable: false },
      { pubkey: passPda, isSigner: false, isWritable: true },
      { pubkey: providerPubkey, isSigner: false, isWritable: true },
      { pubkey: ownerPubkey, isSigner: false, isWritable: true },
      { pubkey: treasuryPubkey, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(discriminator),
  });

  const txSig = await sendAndConfirmInstruction(connection, wallet, ix, onTransactionSent, onTransactionPrepared, publishUnlockLifecycle);
  return {
    id: txSig,
    device_id: deviceId,
    space_name: spaceName,
    holder: wallet.publicKey.toBase58(),
    tx_sig: txSig,
    solscan_url: getSolscanUrl(txSig),
    amount_sol: null,
    split: null,
    estimated_lamports: estimates,
    accounting_source: 'estimate-not-payment-proof',
    timestamp: Math.floor(Date.now() / 1000),
  };
}
