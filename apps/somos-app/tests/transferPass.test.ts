import { describe, expect, it } from 'bun:test';
import { PublicKey } from '@solana/web3.js';
import {
  buildTransferPassInstruction,
  getInstructionDiscriminator,
  validateTransferRecipient,
} from '../src/solana/anchorClient';
import { DECLARED_PROGRAM_ID } from '../src/solana/config';

const holder = new PublicKey(Uint8Array.from({ length: 32 }, () => 31));
const recipient = new PublicKey(Uint8Array.from({ length: 32 }, () => 32));
const passPda = new PublicKey(Uint8Array.from({ length: 32 }, () => 33));

describe('P2P transfer_pass instruction', () => {
  it('uses the official IDL discriminator', async () => {
    const discriminator = await getInstructionDiscriminator('transferPass');
    expect([...discriminator]).toEqual([171, 41, 222, 19, 98, 43, 65, 14]);
  });

  it('derives every instruction discriminator from the official IDL names', async () => {
    expect([...(await getInstructionDiscriminator('createSpace'))]).toEqual([69, 22, 245, 34, 33, 119, 100, 172]);
    expect([...(await getInstructionDiscriminator('mintPass'))]).toEqual([142, 56, 26, 197, 227, 241, 84, 174]);
    expect([...(await getInstructionDiscriminator('unlockAndSplit'))]).toEqual([168, 26, 255, 9, 170, 134, 14, 50]);
  });

  it('uses holder, new holder, and AccessPass PDA in the exact contract order', async () => {
    const instruction = buildTransferPassInstruction({
      holder,
      newHolder: recipient,
      passPda,
      discriminator: await getInstructionDiscriminator('transferPass'),
    });

    expect(instruction.programId.toBase58()).toBe(DECLARED_PROGRAM_ID);
    expect(instruction.keys.map((key) => key.pubkey.toBase58())).toEqual([
      holder.toBase58(),
      recipient.toBase58(),
      passPda.toBase58(),
    ]);
    expect(instruction.keys.map((key) => [key.isSigner, key.isWritable])).toEqual([
      [true, false],
      [false, false],
      [false, true],
    ]);
    expect(instruction.data).toEqual(Buffer.from([171, 41, 222, 19, 98, 43, 65, 14]));
  });

  it('validates the recipient and rejects self-transfer', () => {
    expect(validateTransferRecipient(holder, recipient.toBase58()).equals(recipient)).toBe(true);
    expect(() => validateTransferRecipient(holder, 'invalid-wallet')).toThrow(
      'not a valid Solana address'
    );
    expect(() => validateTransferRecipient(holder, holder.toBase58())).toThrow('must be different');
  });
});
