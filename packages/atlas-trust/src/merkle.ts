/**
 * RFC 6962-style Merkle hashing — canonical v1.
 *
 * Leaf:  SHA-256(0x00 || UTF-8(leafData))
 * Node:  SHA-256(0x01 || rawBytes(leftHash) || rawBytes(rightHash))
 *
 * This matches fieldwright/core/model Engines.kt MerkleHash byte-for-byte.
 * Any platform that computes or verifies a Merkle leaf MUST use these functions.
 */
import { createHash } from 'node:crypto';

const LEAF_PREFIX = 0x00;
const NODE_PREFIX = 0x01;

export function merkleLeafHash(leafData: string): string {
  const prefix = Buffer.from([LEAF_PREFIX]);
  const data = Buffer.from(leafData, 'utf8');
  return createHash('sha256').update(Buffer.concat([prefix, data])).digest('hex');
}

export function merkleNodeHash(leftHash: string, rightHash: string): string {
  const prefix = Buffer.from([NODE_PREFIX]);
  const left = hexToBytes(leftHash);
  const right = hexToBytes(rightHash);
  return createHash('sha256').update(Buffer.concat([prefix, left, right])).digest('hex');
}

export function hexToBytes(hex: string): Buffer {
  if (hex.length % 2 !== 0) throw new Error('Hex string must have even length');
  return Buffer.from(hex, 'hex');
}

export function bytesToHex(bytes: Buffer | Uint8Array): string {
  return Buffer.from(bytes).toString('hex');
}
