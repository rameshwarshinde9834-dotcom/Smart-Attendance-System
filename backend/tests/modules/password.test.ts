import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '@/modules/auth/password.js';

describe('Adaptive password hashing (scrypt)', () => {
  it('hashes passwords with unique salts and verifies valid credentials', async () => {
    const hashA = await hashPassword('campus2026');
    const hashB = await hashPassword('campus2026');

    expect(hashA).not.toBe(hashB);
    expect(hashA.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('campus2026', hashA)).toBe(true);
    expect(await verifyPassword('wrong-pass', hashA)).toBe(false);
  });

  it('rejects malformed stored password hashes cleanly', async () => {
    expect(await verifyPassword('campus2026', 'not-a-valid-hash')).toBe(false);
    expect(await verifyPassword('campus2026', 'scrypt$bad$format')).toBe(false);
  });
});
