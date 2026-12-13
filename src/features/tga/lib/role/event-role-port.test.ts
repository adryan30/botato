import { describe, expect, it } from 'vitest';
import { formatEventRoleName } from './event-role-port.js';

describe('formatEventRoleName', () => {
  it('prefixes non-TGA event names and keeps TGA-prefixed names clean', () => {
    expect(formatEventRoleName('Natal')).toBe('TGA — Natal');
    expect(formatEventRoleName('TGA 2026')).toBe('TGA 2026');
    expect(formatEventRoleName('tga de inverno')).toBe('tga de inverno');
  });

  it('truncates long names to Discord role name limit', () => {
    const name = formatEventRoleName('a'.repeat(120));
    expect(name.length).toBe(100);
    expect(name.startsWith('TGA — ')).toBe(true);
  });
});
