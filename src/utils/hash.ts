

import * as argon2 from 'argon2';
import { randomBytes } from 'crypto';

const ARGON2_OPTIONS: argon2.Options & { raw?: false } = {
  type: argon2.argon2id,  
  memoryCost: 65536,       
  timeCost: 3,             
  parallelism: 4,          
};

export function generateApiKey(): string {
  const randomPart = randomBytes(32).toString('hex');
  return `vgk_${randomPart}`;
}

export function extractKeyPrefix(rawKey: string): string {
  return rawKey.substring(0, 12); 
}

export async function hashApiKey(rawKey: string): Promise<string> {
  return argon2.hash(rawKey, ARGON2_OPTIONS);
}

export async function verifyApiKey(rawKey: string, storedHash: string): Promise<boolean> {
  try {
    return await argon2.verify(storedHash, rawKey);
  } catch {
    return false;
  }
}

import { createHash } from 'crypto';

export function sha256(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

export function computeAuditChainHash(
  entryContent: Record<string, unknown>,
  previousHash: string
): string {
  const serialized = JSON.stringify(entryContent, Object.keys(entryContent).sort());

  return sha256(serialized + previousHash);
}

export const GENESIS_HASH = sha256('VELOZITY_AUDIT_GENESIS');