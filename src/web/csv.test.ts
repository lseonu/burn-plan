import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';

describe('toCsv', () => {
  it('quotes fields containing commas', () => {
    expect(toCsv([{ role: 'Mid, lane' }], ['role'])).toBe('role\r\n"Mid, lane"');
  });

  it('escapes quotes in quoted fields', () => {
    expect(toCsv([{ player: 'The "Best"' }], ['player'])).toBe('player\r\n"The ""Best"""');
  });

  it('serializes null values as empty fields', () => {
    expect(toCsv([{ player: null, champion: 'Ahri', games: 0 }], ['player', 'champion', 'games']))
      .toBe('player,champion,games\r\n,Ahri,0');
  });
});