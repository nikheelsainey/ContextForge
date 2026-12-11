import { describe, expect, it } from 'vitest';
import { cleanDocument, normalizeText, sha256 } from '../src/processing/cleaner.js';

describe('cleaner', () => {
  it('normalizes whitespace and strips consecutive duplicate nav lines', () => {
    const raw = 'Menu\nMenu\n\n\nHello   world!\r\nSecond line\twith tabs.';
    expect(normalizeText(raw)).toBe('Menu\n\nHello world!\nSecond line with tabs.');
  });

  it('produces deterministic SHA-256 hashes for deduplication', () => {
    const doc = cleanDocument({
      sourceUri: 'https://example.com',
      sourceType: 'web',
      title: '  Example   Page  ',
      rawContent: 'Clean   text content.',
      metadata: {},
    });

    expect(doc.title).toBe('Example Page');
    expect(doc.wordCount).toBe(3);
    expect(doc.contentHash).toBe(sha256('Clean text content.'));
  });
});
