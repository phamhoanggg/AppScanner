import { describe, expect, it } from 'vitest';
import { iconUrl } from './iconUrl';
import { normalizeText } from './text';

describe('normalizeText', () => {
  it('lets unaccented queries match Vietnamese titles', () => {
    expect(normalizeText('Đại Chiến Zombie')).toBe('dai chien zombie');
    expect(normalizeText('Phân Loại Đồ Vật')).toContain(normalizeText('đồ vat'));
  });
});

describe('iconUrl', () => {
  it('requests small icons from both store CDNs and leaves other URLs alone', () => {
    expect(iconUrl('https://play-lh.googleusercontent.com/abc-DEF_1', 40)).toBe(
      'https://play-lh.googleusercontent.com/abc-DEF_1=s80'
    );
    expect(iconUrl('https://is1-ssl.mzstatic.com/x/AppIcon.png/512x512bb.jpg', 40)).toBe(
      'https://is1-ssl.mzstatic.com/x/AppIcon.png/80x80bb.jpg'
    );
    expect(iconUrl('https://example.com/icon.png', 40)).toBe('https://example.com/icon.png');
  });
});
