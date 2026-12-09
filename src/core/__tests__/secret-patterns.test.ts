import { describe, it, expect } from 'vitest';
import { SECRET_FORMATS, secretFormat } from '../secret-patterns.js';

describe('SECRET_FORMATS', () => {
  it('has unique ids, and every detection regex is global', () => {
    const ids = SECRET_FORMATS.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of SECRET_FORMATS) expect(f.regex.flags, f.id).toContain('g');
  });

  it('lists Anthropic before OpenAI so sk-ant- keys take the specific format', () => {
    const ids = SECRET_FORMATS.map((f) => f.id);
    expect(ids.indexOf('anthropic')).toBeLessThan(ids.indexOf('openai'));
  });

  it('covers the prefixes mcp-security and redaction used to disagree on', () => {
    const samples: Record<string, string> = {
      npm: `npm_${'a1B2c3D4e5F6'.repeat(3)}`,
      google: 'AIzaSyA1234567890abcdefghijklmnopqrstuv',
      'stripe-live': `sk_live_${'abcdefghijklmnopqrstuvwx'}`,
      'github-ghs': 'ghs_abcdefghijklmnopqrstuvwxyz0123456789',
      'github-gho': 'gho_abcdefghijklmnopqrstuvwxyz0123456789',
      'github-ghr': 'ghr_abcdefghijklmnopqrstuvwxyz0123456789',
      'aws-asia': 'ASIAIOSFODNN7ZTEMABC',
      'gitlab-pat': `glpat-${'Ab1Cd2Ef3Gh4Ij5Kl6Mn'}`,
      jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.abcdefghijklmnopqrstuvwxyz0123',
      square: `sq0atp-${'Ab1Cd2Ef3Gh4Ij5Kl6Mn7o'}`,
      'age-secret-key': `AGE-SECRET-KEY-1${'QQ2RR3SS4TT5UU6VV7WW8XX9YY0ZZ'.repeat(2)}`,
    };
    for (const [id, sample] of Object.entries(samples)) {
      const m = [...`value=${sample};`.matchAll(secretFormat(id).regex)];
      expect(
        m.map((x) => x[0]),
        id,
      ).toEqual([sample]);
    }
  });

  it('throws on an unknown format id', () => {
    expect(() => secretFormat('nope')).toThrow(/unknown secret format/);
  });
});
