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

const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env;

export const USE_MOCK = env.VITE_USE_MOCK !== 'false';
export const PROGRAM_ID = new PublicKey(
  env.VITE_PROGRAM_ID || '11111111111111111111111111111111'
);

export const supabase: SupabaseClient | null =
  env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY
    ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY)
    : null;

export interface SplitConfig {
  providerBps: number;
  ownerBps: number;
  treasuryBps: number;
}

export interface AccessLogEvent {
  id: string;
  device_id: string;
  space_name: string;
  holder: string;
  tx_sig: string;
  solscan_url: string;
  amount_sol: number;
  split: {
    provider: number;
    owner: number;
    treasury: number;
  };
  pulse_seconds: number;
  timestamp: number;
}

export const getSolscanUrl = (txSig: string): string =>
  `https://solscan.io/tx/${txSig}?cluster=devnet`;

const generateMockSig = (): string => {
  const chars = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let result = '';
  for (let i = 0; i < 64; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

export const emitLocalUnlockEvent = (payload: AccessLogEvent): void => {
  window.dispatchEvent(new CustomEvent<AccessLogEvent>('somos:lock-opened', { detail: payload }));
};

// =========================
// BORSH & ANCHOR HELPERS (WEB3.JS PURO)
// =========================

async function getAnchorDiscriminator(instructionName: string): Promise<Uint8Array> {
  const preimage = new TextEncoder().encode(`global:${instructionName}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', preimage);
  return new Uint8Array(hashBuffer).slice(0, 8);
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

async function sendAndConfirmInstruction(
  connection: Connection,
  wallet: AnchorWallet,
  instruction: TransactionInstruction
): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({
    feePayer: wallet.publicKey,
    recentBlockhash: blockhash,
  }).add(instruction);

  const signedTx = await wallet.signTransaction(tx);
  const txSig = await connection.sendRawTransaction(signedTx.serialize(), {
    skipPreflight: false,
    preflightCommitment: 'confirmed',
  });

  await connection.confirmTransaction(
    { signature: txSig, blockhash, lastValidBlockHeight },
    'confirmed'
  );

  return txSig;
}

export const deriveSpacePda = (ownerPubkey: PublicKey, spaceId: string): PublicKey => {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from('space'), ownerPubkey.toBytes(), Buffer.from(spaceId)],
    PROGRAM_ID
  );
  return pda;
};

export const derivePassPda = (spacePda: PublicKey, passId: string): PublicKey => {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from('pass'), spacePda.toBytes(), Buffer.from(passId)],
    PROGRAM_ID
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
  priceSol: number;
  providerPubkey: string;
  treasuryPubkey: string;
  split: SplitConfig;
}): Promise<{ txSig: string; solscanUrl: string; spacePda: string }> {
  const { connection, wallet, spaceId, deviceId, priceSol, providerPubkey, treasuryPubkey, split } =
    params;

  if (split.providerBps + split.ownerBps + split.treasuryBps !== 10000) {
    throw new Error('Split must equal exactly 10,000 basis points (100%).');
  }

  if (USE_MOCK) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    const txSig = generateMockSig();
    return { txSig, solscanUrl: getSolscanUrl(txSig), spacePda: 'MockSpacePda11111111111111111' };
  }

  if (!wallet) {
    throw new Error('Connect your Phantom/Solflare wallet on Devnet first.');
  }

  const priceLamports = BigInt(Math.round(priceSol * 1_000_000_000));
  const spacePda = deriveSpacePda(wallet.publicKey, spaceId);

  const resolvedProvider =
    providerPubkey === '11111111111111111111111111111111'
      ? wallet.publicKey
      : new PublicKey(providerPubkey);
  const resolvedTreasury =
    treasuryPubkey === '11111111111111111111111111111111'
      ? wallet.publicKey
      : new PublicKey(treasuryPubkey);

  const discriminator = await getAnchorDiscriminator('create_space');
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
    programId: PROGRAM_ID,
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

  return {
    txSig,
    solscanUrl: getSolscanUrl(txSig),
    spacePda: spacePda.toBase58(),
  };
}

export async function mintPassOnChain(params: {
  connection: Connection;
  wallet: AnchorWallet | undefined;
  spaceId: string;
  passId: string;
  holderPubkey?: string;
  durationSeconds?: number;
  transferable?: boolean;
}): Promise<{ txSig: string; solscanUrl: string; passPda: string }> {
  const {
    connection,
    wallet,
    spaceId,
    passId,
    holderPubkey,
    durationSeconds = 3600,
    transferable = true,
  } = params;

  if (!wallet) {
    throw new Error('Connect your wallet on Devnet first.');
  }

  const spacePda = deriveSpacePda(wallet.publicKey, spaceId);
  const passPda = derivePassPda(spacePda, passId);
  const holder = holderPubkey ? new PublicKey(holderPubkey) : wallet.publicKey;

  const now = Math.floor(Date.now() / 1000);
  const validFrom = BigInt(now - 60);
  const validUntil = BigInt(now + durationSeconds);

  const discriminator = await getAnchorDiscriminator('mint_pass');
  const data = concatBytes([
    discriminator,
    encodeString(passId),
    encodeI64(validFrom),
    encodeI64(validUntil),
    encodeBool(transferable),
  ]);

  const ix = new TransactionInstruction({
    programId: PROGRAM_ID,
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

  return {
    txSig,
    solscanUrl: getSolscanUrl(txSig),
    passPda: passPda.toBase58(),
  };
}

export async function unlockAndSplitOnChain(params: {
  connection: Connection;
  wallet: AnchorWallet | undefined;
  spaceId?: string;
  passId?: string;
  spacePda?: PublicKey;
  passPda?: PublicKey;
  providerPubkey?: PublicKey;
  ownerPubkey?: PublicKey;
  treasuryPubkey?: PublicKey;
  deviceId: string;
  spaceName: string;
  amountSol: number;
  split: SplitConfig;
}): Promise<AccessLogEvent> {
  const {
    connection,
    wallet,
    spaceId = 'SOMOS-ROOM-01',
    passId = 'PASS-DEMO-01',
    spacePda,
    passPda,
    providerPubkey,
    ownerPubkey,
    treasuryPubkey,
    deviceId,
    spaceName,
    amountSol,
    split,
  } = params;

  const holderStr = wallet?.publicKey.toBase58() || '7xK9mP4vQ2nR8sT1wY5zB3cF6hJ9kL2mN4pQ8rS3fA2';
  const providerAmount = Number(((amountSol * split.providerBps) / 10000).toFixed(4));
  const ownerAmount = Number(((amountSol * split.ownerBps) / 10000).toFixed(4));
  const treasuryAmount = Number((amountSol - providerAmount - ownerAmount).toFixed(4));

  if (USE_MOCK) {
    await new Promise((resolve) => setTimeout(resolve, 900));
    const txSig = generateMockSig();
    const event: AccessLogEvent = {
      id: crypto.randomUUID(),
      device_id: deviceId,
      space_name: spaceName,
      holder: holderStr,
      tx_sig: txSig,
      solscan_url: getSolscanUrl(txSig),
      amount_sol: amountSol,
      split: {
        provider: providerAmount,
        owner: ownerAmount,
        treasury: treasuryAmount,
      },
      pulse_seconds: 5,
      timestamp: Math.floor(Date.now() / 1000),
    };
    emitLocalUnlockEvent(event);
    return event;
  }

  if (!wallet) {
    throw new Error('Connect a Solana wallet on Devnet first.');
  }

  const resolvedOwner = ownerPubkey || wallet.publicKey;
  const resolvedSpacePda = spacePda || deriveSpacePda(resolvedOwner, spaceId);
  const resolvedPassPda = passPda || derivePassPda(resolvedSpacePda, passId);
  const resolvedProvider = providerPubkey || wallet.publicKey;
  const resolvedTreasury = treasuryPubkey || wallet.publicKey;

  const discriminator = await getAnchorDiscriminator('unlock_and_split');
  const data = Buffer.from(discriminator);

  const ix = new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
      { pubkey: resolvedSpacePda, isSigner: false, isWritable: false },
      { pubkey: resolvedPassPda, isSigner: false, isWritable: true },
      { pubkey: resolvedProvider, isSigner: false, isWritable: true },
      { pubkey: resolvedOwner, isSigner: false, isWritable: true },
      { pubkey: resolvedTreasury, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });

  const txSig = await sendAndConfirmInstruction(connection, wallet, ix);

  const event: AccessLogEvent = {
    id: txSig,
    device_id: deviceId,
    space_name: spaceName,
    holder: wallet.publicKey.toBase58(),
    tx_sig: txSig,
    solscan_url: getSolscanUrl(txSig),
    amount_sol: amountSol,
    split: {
      provider: providerAmount,
      owner: ownerAmount,
      treasury: treasuryAmount,
    },
    pulse_seconds: 5,
    timestamp: Math.floor(Date.now() / 1000),
  };

  emitLocalUnlockEvent(event);
  return event;
}