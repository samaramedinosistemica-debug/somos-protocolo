import { validatePassDates, validateBasisPointSplit } from './validation';
import { Connection, PublicKey } from '@solana/web3.js';
import { requireProgramId } from './config';
import { assertDevnetConnection, assertProgramExecutable } from './network';

export interface AccessPassAccount {
  publicKey: PublicKey;
  spacePubkey: PublicKey;
  holderPubkey: PublicKey;
  passId: string;
  validFrom: number;
  validUntil: number;
  isUsed: boolean;
  transferable: boolean;
  bump: number;
}

export interface SpaceConfigAccount {
  publicKey: PublicKey;
  ownerPubkey: PublicKey;
  providerPubkey: PublicKey;
  treasuryPubkey: PublicKey;
  providerBps: number;
  ownerBps: number;
  treasuryBps: number;
  priceLamports: bigint;
  spaceId: string;
  deviceId: string;
  isActive: boolean;
  bump: number;
}

export interface WalletPassRecord {
  pass: AccessPassAccount;
  space: SpaceConfigAccount | null;
}

export type PassStatus = 'upcoming' | 'active' | 'expired' | 'used';

export async function getAccountDiscriminator(accountName: string): Promise<Uint8Array> {
  const preimage = new TextEncoder().encode(`account:${accountName}`);
  const hash = await crypto.subtle.digest('SHA-256', preimage);
  return new Uint8Array(hash).slice(0, 8);
}

function hasDiscriminator(data: Uint8Array, discriminator: Uint8Array): boolean {
  return data.length >= 8 && discriminator.every((byte, index) => data[index] === byte);
}

class AccountReader {
  private offset = 8;

  constructor(private readonly data: Uint8Array) {
    if (data.length < 8) throw new Error('Anchor account data is shorter than its discriminator.');
  }

  readPublicKey(): PublicKey {
    return new PublicKey(this.readBytes(32));
  }

  readString(): string {
    const length = this.readU32();
    if (length > 32) throw new Error('Anchor account string exceeds the contract limit of 32 bytes.');
    return new TextDecoder().decode(this.readBytes(length));
  }

  readU16(): number {
    const bytes = this.readBytes(2);
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint16(0, true);
  }

  readU64(): bigint {
    const bytes = this.readBytes(8);
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getBigUint64(0, true);
  }

  readI64(): number {
    const bytes = this.readBytes(8);
    const value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getBigInt64(0, true);
    const number = Number(value);
    if (!Number.isSafeInteger(number)) throw new Error('Anchor i64 timestamp exceeds the safe JavaScript range.');
    return number;
  }

  readBool(): boolean {
    const value = this.readBytes(1)[0];
    if (value !== 0 && value !== 1) throw new Error('Invalid Anchor boolean value.');
    return value === 1;
  }

  readU8(): number {
    return this.readBytes(1)[0] ?? 0;
  }

  private readU32(): number {
    const bytes = this.readBytes(4);
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true);
  }

  private readBytes(length: number): Uint8Array {
    const end = this.offset + length;
    if (end > this.data.length) throw new Error('Anchor account data ended unexpectedly.');
    const result = this.data.slice(this.offset, end);
    this.offset = end;
    return result;
  }
}

export function decodeAccessPass(
  data: Uint8Array,
  discriminator: Uint8Array
): Omit<AccessPassAccount, 'publicKey'> {
  if (!hasDiscriminator(data, discriminator)) throw new Error('Not an AccessPass account.');
  const reader = new AccountReader(data);
  const spacePubkey = reader.readPublicKey();
  const holderPubkey = reader.readPublicKey();
  const passId = reader.readString();
  const validFrom = reader.readI64();
  const validUntil = reader.readI64();
  validatePassDates(validFrom, validUntil);
  const isUsed = reader.readBool();
  const transferable = reader.readBool();
  const bump = reader.readU8();
  return {
    spacePubkey,
    holderPubkey,
    passId,
    validFrom,
    validUntil,
    isUsed,
    transferable,
    bump,
  };
}

export function decodeSpaceConfig(
  data: Uint8Array,
  discriminator: Uint8Array
): Omit<SpaceConfigAccount, 'publicKey'> {
  if (!hasDiscriminator(data, discriminator)) throw new Error('Not a SpaceConfig account.');
  const reader = new AccountReader(data);
  const ownerPubkey = reader.readPublicKey();
  const providerPubkey = reader.readPublicKey();
  const treasuryPubkey = reader.readPublicKey();
  const providerBps = reader.readU16();
  const ownerBps = reader.readU16();
  const treasuryBps = reader.readU16();
  validateBasisPointSplit({ providerBps, ownerBps, treasuryBps });
  const priceLamports = reader.readU64();
  const spaceId = reader.readString();
  const deviceId = reader.readString();
  const isActive = reader.readBool();
  const bump = reader.readU8();
  return {
    ownerPubkey,
    providerPubkey,
    treasuryPubkey,
    providerBps,
    ownerBps,
    treasuryBps,
    priceLamports,
    spaceId,
    deviceId,
    isActive,
    bump,
  };
}

export function getPassStatus(pass: AccessPassAccount, nowSeconds = Math.floor(Date.now() / 1000)): PassStatus {
  if (pass.isUsed) return 'used';
  if (nowSeconds < pass.validFrom) return 'upcoming';
  if (nowSeconds > pass.validUntil) return 'expired';
  return 'active';
}

interface ProgramAccountFixture {
  pubkey: PublicKey;
  account: { data: Uint8Array };
}

interface ReadAccountsParams {
  connection: Connection;
  programId?: PublicKey;
}

async function readProgramAccounts(
  params: ReadAccountsParams
): Promise<{ accounts: ProgramAccountFixture[]; programId: PublicKey }> {
  const programId = params.programId ?? requireProgramId();
  await assertDevnetConnection(params.connection);
  await assertProgramExecutable(params.connection, programId);
  const accounts = (await params.connection.getProgramAccounts(programId, {
    commitment: 'confirmed',
  })) as unknown as ProgramAccountFixture[];
  return { accounts, programId };
}

async function readSpacesByAddress(
  connection: Connection,
  addresses: PublicKey[]
): Promise<Map<string, SpaceConfigAccount>> {
  const spaces = new Map<string, SpaceConfigAccount>();
  if (addresses.length === 0) return spaces;
  const discriminator = await getAccountDiscriminator('SpaceConfig');

  for (let start = 0; start < addresses.length; start += 100) {
    const chunk = addresses.slice(start, start + 100);
    const accounts = await connection.getMultipleAccountsInfo(chunk, 'confirmed');
    accounts.forEach((data, index) => {
      const address = chunk[index];
      if (!data || !address || !data.owner.equals(requireProgramId()) || !hasDiscriminator(data.data, discriminator)) return;
      const space = { ...decodeSpaceConfig(data.data, discriminator), publicKey: address };
      spaces.set(address.toBase58(), space);
    });
  }
  return spaces;
}

export async function fetchWalletPasses(params: {
  connection: Connection;
  holder: PublicKey;
  programId?: PublicKey;
}): Promise<WalletPassRecord[]> {
  const { accounts } = await readProgramAccounts(params);
  const discriminator = await getAccountDiscriminator('AccessPass');
  const passes: AccessPassAccount[] = [];

  for (const item of accounts) {
    if (!hasDiscriminator(item.account.data, discriminator)) continue;
    const decoded = decodeAccessPass(item.account.data, discriminator);
    if (!decoded.holderPubkey.equals(params.holder)) continue;
    passes.push({ ...decoded, publicKey: item.pubkey });
  }

  const uniqueSpaceAddresses = [...new Map(passes.map((pass) => [pass.spacePubkey.toBase58(), pass.spacePubkey])).values()];
  const spaces = await readSpacesByAddress(params.connection, uniqueSpaceAddresses);
  return passes.map((pass) => ({
    pass,
    space: spaces.get(pass.spacePubkey.toBase58()) ?? null,
  }));
}

export async function fetchOwnedSpaces(params: {
  connection: Connection;
  owner: PublicKey;
  programId?: PublicKey;
}): Promise<SpaceConfigAccount[]> {
  const { accounts } = await readProgramAccounts(params);
  const discriminator = await getAccountDiscriminator('SpaceConfig');
  const spaces: SpaceConfigAccount[] = [];

  for (const item of accounts) {
    if (!hasDiscriminator(item.account.data, discriminator)) continue;
    const decoded = decodeSpaceConfig(item.account.data, discriminator);
    if (!decoded.ownerPubkey.equals(params.owner)) continue;
    spaces.push({ ...decoded, publicKey: item.pubkey });
  }
  return spaces;
}

export async function readVerifiedPass(connection: Connection, address: PublicKey): Promise<AccessPassAccount> {
  const programId = requireProgramId();
  await assertDevnetConnection(connection);
  await assertProgramExecutable(connection, programId);
  const account = await connection.getAccountInfo(address, 'confirmed');
  if (!account || !account.owner.equals(programId)) throw new Error('AccessPass oficial indisponível. Operação bloqueada.');
  return { ...decodeAccessPass(account.data, await getAccountDiscriminator('AccessPass')), publicKey: address };
}
