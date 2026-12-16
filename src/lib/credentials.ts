import { createHash, randomBytes } from 'node:crypto';

export function generateApiKey(): { plainKey: string; apiKeyHash: string } {
  const plainKey = `atl_${randomBytes(16).toString('hex')}`;
  const apiKeyHash = createHash('sha256').update(plainKey).digest('hex');
  return { plainKey, apiKeyHash };
}
