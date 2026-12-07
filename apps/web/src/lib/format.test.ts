import { describe, expect, it } from 'vitest';
import { centsToInput, formatBytes, formatDuration, formatKeyLong, formatLimit, formatMoney, formatServicePrice, parseMoneyInput } from './format';

describe('parseMoneyInput', () => {
  it.each([
    ['29,99', 2999],
    ['29.99', 2999],
    ['29', 2900],
    ['29,9', 2990],
    [' 49,00 € ', 4900],
    ['1.299', 129900],
    ['1.299,50', 129950],
    ['12.345.678', 1234567800],
    ['0', 0],
  ])('%s → %i céntimos', (input, cents) => {
    expect(parseMoneyInput(input)).toBe(cents);
  });

  it.each(['', 'abc', '29,999', '-5', '1,299.50', '12.34.56', '1.29.9'])('rechaza %j', (input) => {
    expect(parseMoneyInput(input)).toBeNull();
  });

  it('es inversa de centsToInput', () => {
    for (const c of [0, 1, 99, 2999, 49900, 129950]) expect(parseMoneyInput(centsToInput(c))).toBe(c);
  });
});

describe('formateadores', () => {
  it('dinero en formato español', () => {
    expect(formatMoney(2999).replace(/\s/g, ' ')).toBe('29,99 €');
  });

  it('duración', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(185.7)).toBe('3:05');
    expect(formatDuration(null)).toBe('–:––');
  });

  it('tonalidad en texto largo', () => {
    expect(formatKeyLong('A', 'minor')).toBe('A menor');
    expect(formatKeyLong('C#', 'major')).toBe('C# mayor');
    expect(formatKeyLong(null, null)).toBeNull();
  });

  it('tamaños y límites', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1,5 KB');
    expect(formatBytes(300 * 1024 * 1024)).toBe('300 MB');
    expect(formatLimit(null, 'reproducciones')).toBe('reproducciones ilimitadas');
    expect(formatLimit(100000, 'reproducciones')).toBe('100.000 reproducciones');
  });
});

describe('formatServicePrice', () => {
  it('precio con su texto, solo el precio, o solo el texto si no hay precio', () => {
    const nb = (x: string) => x.replace(/\s/g, ' ');
    expect(nb(formatServicePrice({ priceCents: 5000, priceLabel: 'por canción' }))).toBe('50,00 € por canción');
    expect(nb(formatServicePrice({ priceCents: 2000, priceLabel: '' }))).toBe('20,00 €');
    expect(formatServicePrice({ priceCents: null, priceLabel: 'Consultar' })).toBe('Consultar');
  });
});
