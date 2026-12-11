import { describe, expect, it } from 'vitest';
import { chunkText } from '../src/processing/chunker.js';

describe('chunker', () => {
  it('splits long text into overlapping chunks with accurate character offsets', () => {
    const text = Array.from({ length: 12 }, (_, i) => `Sentence number ${i + 1} explains RAG chunking clearly.`).join(' ');
    const chunks = chunkText(text, { chunkSize: 160, chunkOverlap: 30 }, { sourceUri: 'test.md' });

    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) {
      expect(chunk.content.length).toBeGreaterThan(0);
      expect(text.slice(chunk.charStart, chunk.charEnd)).toBe(chunk.content);
      expect(chunk.metadata.sourceUri).toBe('test.md');
    }
  });
});
