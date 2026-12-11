import type { TextChunk } from '../types.js';

export interface ChunkerOptions {
  chunkSize: number;
  chunkOverlap: number;
}

const SEPARATORS = ['\n\n', '\n', '. ', '? ', '! ', '; ', ', ', ' '];

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function findSplitPoint(text: string, start: number, maxEnd: number): number {
  if (maxEnd >= text.length) return text.length;

  const minBreak = start + Math.floor((maxEnd - start) * 0.55);
  const windowText = text.slice(minBreak, maxEnd);

  for (const sep of SEPARATORS) {
    const idx = windowText.lastIndexOf(sep);
    if (idx !== -1) {
      return minBreak + idx + sep.length;
    }
  }

  return maxEnd;
}

/**
 * Splits normalized text into overlapping, sentence/paragraph-aware chunks
 * while preserving exact character offsets for citation and traceability.
 */
export function chunkText(
  text: string,
  options: ChunkerOptions,
  baseMetadata: Record<string, unknown> = {},
): TextChunk[] {
  const chunkSize = Math.max(100, options.chunkSize);
  const chunkOverlap = Math.min(Math.max(0, options.chunkOverlap), Math.floor(chunkSize * 0.5));

  const trimmed = text.trim();
  if (!trimmed) return [];

  const chunks: TextChunk[] = [];
  let cursor = 0;
  let chunkIndex = 0;

  while (cursor < trimmed.length) {
    const targetEnd = Math.min(trimmed.length, cursor + chunkSize);
    const splitEnd = findSplitPoint(trimmed, cursor, targetEnd);
    const rawSlice = trimmed.slice(cursor, splitEnd);
    const content = rawSlice.trim();

    if (content.length > 0) {
      const leadingTrim = rawSlice.indexOf(content);
      const charStart = cursor + Math.max(0, leadingTrim);
      const charEnd = charStart + content.length;

      chunks.push({
        chunkIndex,
        content,
        tokenEstimate: estimateTokens(content),
        charStart,
        charEnd,
        metadata: {
          ...baseMetadata,
          chunkIndex,
          charStart,
          charEnd,
        },
      });
      chunkIndex += 1;
    }

    if (splitEnd >= trimmed.length) break;

    const nextCursor = Math.max(cursor + 1, splitEnd - chunkOverlap);
    cursor = nextCursor;
  }

  return chunks;
}
