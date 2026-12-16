import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { generateApiKey } from './credentials';

describe('generateApiKey()', () => {
  it('generates a plain key starting with atl_ and 32 hex chars', () => {
    const { plainKey, apiKeyHash } = generateApiKey();
    expect(plainKey).toMatch(/^atl_[0-9a-f]{32}$/);
    expect(apiKeyHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('produces apiKeyHash matching the SHA-256 hex digest of plainKey', () => {
    const { plainKey, apiKeyHash } = generateApiKey();
    const expectedHash = createHash('sha256').update(plainKey).digest('hex');
    expect(apiKeyHash).toBe(expectedHash);
  });

  it('produces distinct keys across consecutive calls', () => {
    const first = generateApiKey();
    const second = generateApiKey();
    expect(first.plainKey).not.toBe(second.plainKey);
    expect(first.apiKeyHash).not.toBe(second.apiKeyHash);
  });
});
