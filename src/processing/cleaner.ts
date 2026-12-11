import crypto from 'node:crypto';
import type { CleanedDocument, RawDocument } from '../types.js';

/**
 * Normalizes whitespace, removes invisible control characters and repeated
 * boilerplate lines, and computes a stable SHA-256 hash for deduplication.
 */
export function normalizeText(input: string): string {
  const cleaned = input
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Deduplicate consecutive identical short lines (often nav/footer leftovers)
  const lines = cleaned.split('\n');
  const deduped: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    const prev = deduped[deduped.length - 1];
    if (trimmed.length > 0 && trimmed === prev && trimmed.length < 120) {
      continue;
    }
    deduped.push(trimmed);
  }

  return deduped.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function sha256(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

export function countWords(text: string): number {
  if (!text.trim()) return 0;
  return text.trim().split(/\s+/).length;
}

export function cleanDocument(raw: RawDocument): CleanedDocument {
  const content = normalizeText(raw.rawContent);
  const title = normalizeText(raw.title) || raw.sourceUri;
  const contentHash = sha256(content);

  return {
    sourceUri: raw.sourceUri,
    sourceType: raw.sourceType,
    title,
    content,
    contentHash,
    wordCount: countWords(content),
    metadata: {
      ...raw.metadata,
      ingestedAt: new Date().toISOString(),
    },
  };
}
