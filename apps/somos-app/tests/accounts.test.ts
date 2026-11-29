import { DECLARED_PROGRAM_ID } from '../src/solana/programIdentity';
import { describe, expect, it } from 'bun:test';
import { Connection, PublicKey } from '@solana/web3.js';
import {
  decodeAccessPass,
  decodeSpaceConfig,
  fetchOwnedSpaces,
  fetchWalletPasses,
  getAccountDiscriminator,
  getPassStatus,
  type AccessPassAccount,
} from '../src/solana/accounts';
import { DEVNET_GENESIS_HASH } from '../src/solana/network';

function concat(chunks: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function u16(value: number): Uint8Array {
  const result = new Uint8Array(2);
  new DataView(result.buffer).setUint16(0, value, true);
  return result;
}

function u64(value: bigint): Uint8Array {
  const result = new Uint8Array(8);
  new DataView(result.buffer).setBigUint64(0, value, true);
  return result;
}

function i64(value: bigint): Uint8Array {
  const result = new Uint8Array(8);
  new DataView(result.buffer).setBigInt64(0, value, true);
  return result;
}

function text(value: string): Uint8Array {
  const encoded = new TextEncoder().encode(value);
  const result = new Uint8Array(4 + encoded.length);
  new DataView(result.buffer).setUint32(0, encoded.length, true);
  result.set(encoded, 4);
  return result;
}

const holder = new PublicKey(Uint8Array.from({ length: 32 }, () => 11));
const otherHolder = new PublicKey(Uint8Array.from({ length: 32 }, () => 12));
const owner = new PublicKey(Uint8Array.from({ length: 32 }, () => 13));
const provider = new PublicKey(Uint8Array.from({ length: 32 }, () => 14));
const treasury = new PublicKey(Uint8Array.from({ length: 32 }, () => 15));
const spaceAddress = new PublicKey(Uint8Array.from({ length: 32 }, () => 16));
const passAddress = new PublicKey(Uint8Array.from({ length: 32 }, () => 17));
const programId = new PublicKey(DECLARED_PROGRAM_ID);

async function passData(passHolder: PublicKey, passId = 'PASS-REAL-1'): Promise<Uint8Array> {
  return concat([
    await getAccountDiscriminator('AccessPass'),
    spaceAddress.toBytes(),
    passHolder.toBytes(),
    text(passId),
    i64(1_700_000_000n),
    i64(1_700_003_600n),
    Uint8Array.of(0),
    Uint8Array.of(1),
    Uint8Array.of(254),
  ]);
}

async function spaceData(spaceOwner: PublicKey = owner): Promise<Uint8Array> {
  return concat([
    await getAccountDiscriminator('SpaceConfig'),
    spaceOwner.toBytes(),
    provider.toBytes(),
    treasury.toBytes(),
    u16(7000),
    u16(2500),
    u16(500),
    u64(100_000_000n),
    text('ROOM-REAL-1'),
    text('ESP32-REAL-1'),
    Uint8Array.of(1),
    Uint8Array.of(253),
  ]);
}

describe('Anchor account reading', () => {
  it('decodes AccessPass using the official field order', async () => {
    const pass = decodeAccessPass(await passData(holder), await getAccountDiscriminator('AccessPass'));
    expect(pass.holderPubkey.equals(holder)).toBe(true);
    expect(pass.spacePubkey.equals(spaceAddress)).toBe(true);
    expect(pass.passId).toBe('PASS-REAL-1');
    expect(pass.validFrom).toBe(1_700_000_000);
    expect(pass.validUntil).toBe(1_700_003_600);
    expect(pass.transferable).toBe(true);
    expect(pass.isUsed).toBe(false);
  });

  it('decodes SpaceConfig and its actual split and space identifiers', async () => {
    const space = decodeSpaceConfig(await spaceData(), await getAccountDiscriminator('SpaceConfig'));
    expect(space.ownerPubkey.equals(owner)).toBe(true);
    expect(space.spaceId).toBe('ROOM-REAL-1');
    expect(space.deviceId).toBe('ESP32-REAL-1');
    expect(space.providerBps).toBe(7000);
    expect(space.ownerBps).toBe(2500);
    expect(space.treasuryBps).toBe(500);
    expect(space.priceLamports).toBe(100_000_000n);
  });

  it('returns only passes held by the connected wallet and resolves their SpaceConfig', async () => {
    const accounts = [
      { pubkey: passAddress, account: { data: await passData(holder) } },
      { pubkey: otherHolder, account: { data: await passData(otherHolder, 'OTHER-PASS') } },
    ];
    const connection = {
      getGenesisHash: async () => DEVNET_GENESIS_HASH,
      getAccountInfo: async () => ({ executable: true }),
      getProgramAccounts: async () => accounts,
      getMultipleAccountsInfo: async () => [{ owner: programId, data: await spaceData() }],
    } as unknown as Connection;

    const result = await fetchWalletPasses({ connection, holder, programId });
    expect(result).toHaveLength(1);
    expect(result[0]?.pass.publicKey.equals(passAddress)).toBe(true);
    expect(result[0]?.pass.passId).toBe('PASS-REAL-1');
    expect(result[0]?.space?.spaceId).toBe('ROOM-REAL-1');
  });

  it('returns an empty list when the wallet has no AccessPass accounts', async () => {
    const connection = {
      getGenesisHash: async () => DEVNET_GENESIS_HASH,
      getAccountInfo: async () => ({ executable: true }),
      getProgramAccounts: async () => [
        { pubkey: passAddress, account: { data: await passData(otherHolder) } },
      ],
      getMultipleAccountsInfo: async () => [],
    } as unknown as Connection;

    await expect(fetchWalletPasses({ connection, holder, programId })).resolves.toEqual([]);
  });

  it('lists only SpaceConfig accounts owned by the connected Admin wallet', async () => {
    const connection = {
      getGenesisHash: async () => DEVNET_GENESIS_HASH,
      getAccountInfo: async () => ({ executable: true }),
      getProgramAccounts: async () => [
        { pubkey: spaceAddress, account: { data: await spaceData(owner) } },
        { pubkey: otherHolder, account: { data: await spaceData(otherHolder) } },
      ],
    } as unknown as Connection;

    const spaces = await fetchOwnedSpaces({ connection, owner, programId });
    expect(spaces).toHaveLength(1);
    expect(spaces[0]?.publicKey.equals(spaceAddress)).toBe(true);
    expect(spaces[0]?.ownerPubkey.equals(owner)).toBe(true);
  });

  it('derives pass status from chain timestamps and isUsed', () => {
    const base: AccessPassAccount = {
      publicKey: passAddress,
      spacePubkey: spaceAddress,
      holderPubkey: holder,
      passId: 'PASS-REAL-1',
      validFrom: 100,
      validUntil: 200,
      isUsed: false,
      transferable: true,
      bump: 255,
    };
    expect(getPassStatus(base, 99)).toBe('upcoming');
    expect(getPassStatus(base, 100)).toBe('active');
    expect(getPassStatus(base, 201)).toBe('expired');
    expect(getPassStatus({ ...base, isUsed: true }, 150)).toBe('used');
  });
});
