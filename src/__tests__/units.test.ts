import { describe, expect, it } from 'vitest';
import { formatLength, parseLength } from '../units';

const FT = 0.3048, IN = 0.0254;

describe('parseLength', () => {
  const cases: [string, number][] = [
    [`12' 6"`, 12 * FT + 6 * IN],
    [`12'6`, 12 * FT + 6 * IN],
    [`12 ft 6 in`, 12 * FT + 6 * IN],
    [`12.5 ft`, 12.5 * FT],
    [`150 in`, 150 * IN],
    [`150"`, 150 * IN],
    [`6 1/2"`, 6.5 * IN],
    [`10' 6-1/2"`, 10 * FT + 6.5 * IN],
    [`3.81 m`, 3.81],
    [`381 cm`, 3.81],
    [`3810mm`, 3.81],
  ];
  for (const [s, v] of cases) it(s, () => expect(parseLength(s, 'm')!).toBeCloseTo(v, 9));
  it('bare number uses default unit', () => {
    expect(parseLength('10', 'ft-in')!).toBeCloseTo(10 * FT, 9);
    expect(parseLength('10', 'm')!).toBeCloseTo(10, 9);
    expect(parseLength('10', 'in')!).toBeCloseTo(10 * IN, 9);
  });
  it('rejects junk', () => expect(parseLength('abc', 'm')).toBeNull());
});

describe('formatLength', () => {
  it('ft-in to nearest quarter inch', () => {
    expect(formatLength(12 * FT + 6.5 * IN, 'ft-in')).toBe(`12' 6½"`);
    expect(formatLength(5 * IN, 'ft-in')).toBe(`5"`);
    expect(formatLength(12 * FT - 0.001 * IN, 'ft-in')).toBe(`12' 0"`);
  });
  it('metric', () => expect(formatLength(3.8123, 'm')).toBe('3.81 m'));
});
