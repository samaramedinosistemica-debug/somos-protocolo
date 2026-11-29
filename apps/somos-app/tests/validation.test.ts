import { describe, expect, it } from 'bun:test';
import { PublicKey } from '@solana/web3.js';
import {
  isValidSolanaAddress,
  parseSolanaAddress,
  splitPercentagesToBps,
} from '../src/solana/validation';

describe('Solana address validation', () => {
  it('accepts a valid wallet address', () => {
    const address = new PublicKey(Uint8Array.from({ length: 32 }, () => 7)).toBase58();
    expect(parseSolanaAddress(address).toBase58()).toBe(address);
    expect(isValidSolanaAddress(address)).toBe(true);
  });

  it('rejects empty and malformed wallet addresses', () => {
    expect(() => parseSolanaAddress('')).toThrow('Solana wallet is required.');
    expect(() => parseSolanaAddress('not-a-wallet')).toThrow('not a valid Solana address');
    expect(isValidSolanaAddress('not-a-wallet')).toBe(false);
  });
});

describe('Admin split validation', () => {
  it('converts the required 70/25/5 split to 10,000 basis points', () => {
    expect(splitPercentagesToBps('70', '25', '5')).toEqual({
      providerBps: 7000,
      ownerBps: 2500,
      treasuryBps: 500,
    });
  });

  it('accepts decimal percentages that total exactly 100%', () => {
    expect(splitPercentagesToBps('70.25', '24.75', '5.00')).toEqual({
      providerBps: 7025,
      ownerBps: 2475,
      treasuryBps: 500,
    });
  });

  it('rejects negative, malformed, and over-100 percentages', () => {
    expect(() => splitPercentagesToBps('-1', '101', '0')).toThrow('non-negative');
    expect(() => splitPercentagesToBps('1.234', '98', '0.766')).toThrow('two decimals');
    expect(() => splitPercentagesToBps('101', '-1', '0')).toThrow('between 0 and 100');
  });

  it('rejects a split whose sum is not exactly 100%', () => {
    expect(() => splitPercentagesToBps('70', '25', '4.99')).toThrow('exactly 100%');
    expect(() => splitPercentagesToBps('70', '25', '5.01')).toThrow('exactly 100%');
  });
});
