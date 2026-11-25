import { describe, expect, it } from 'vitest';
import { chairQrLink, isQrToken, parseChairQrText } from './qr.ts';

const token = 'Ab3_-xYz0123456789AbCd';

describe('QR links', () => {
  it('builds the label link without a double slash', () => {
    expect(chairQrLink('https://site.example', token)).toBe(`https://site.example/c/${token}`);
    expect(chairQrLink('https://site.example/', token)).toBe(`https://site.example/c/${token}`);
  });

  it('accepts only URL-safe tokens of a sensible length', () => {
    expect(isQrToken(token)).toBe(true);
    expect(isQrToken('short')).toBe(false);
    expect(isQrToken('has space in it 1234567')).toBe(false);
    expect(isQrToken('a'.repeat(65))).toBe(false);
  });
});

describe('parseChairQrText', () => {
  it('reads the token from a link on any address', () => {
    expect(parseChairQrText(`https://galgalook.example/c/${token}`)).toBe(token);
    expect(parseChairQrText(`https://abc-def.trycloudflare.com/c/${token}/`)).toBe(token);
    expect(parseChairQrText(`http://192.168.1.20:5173/c/${token}?x=1`)).toBe(token);
  });

  it('reads a path or a bare token', () => {
    expect(parseChairQrText(`/c/${token}`)).toBe(token);
    expect(parseChairQrText(`  ${token}\n`)).toBe(token);
  });

  it('refuses other QR codes', () => {
    expect(parseChairQrText('https://example.com/menu')).toBeNull();
    expect(parseChairQrText('https://example.com/c/')).toBeNull();
    expect(parseChairQrText('https://example.com/c/bad token')).toBeNull();
    expect(parseChairQrText('WC-000005')).toBeNull();
    expect(parseChairQrText('')).toBeNull();
  });
});
