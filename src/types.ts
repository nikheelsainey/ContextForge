export type SourceType = 'web' | 'youtube' | 'file';

export interface RawDocument {
  sourceUri: string;
  sourceType: SourceType;
  title: string;
  rawContent: string;
  metadata: Record<string, unknown>;
}

export interface CleanedDocument {
  sourceUri: string;
  sourceType: SourceType;
  title: string;
  content: string;
  contentHash: string;
  wordCount: number;
  metadata: Record<string, unknown>;
}

export interface TextChunk {
  chunkIndex: number;
  content: string;
  tokenEstimate: number;
  charStart: number;
  charEnd: number;
  metadata: Record<string, unknown>;
}

export interface StoredDocument {
  id: number;
  sourceUri: string;
  sourceType: SourceType;
  title: string;
  contentHash: string;
  wordCount: number;
  chunkCount: number;
  createdAt: string;
  updatedAt: string;
  metadata: Record<string, unknown>;
}

export interface SearchResult {
  chunkId: number;
  documentId: number;
  sourceUri: string;
  sourceType: SourceType;
  title: string;
  chunkIndex: number;
  content: string;
  score: number;
  metadata: Record<string, unknown>;
}

export interface IngestOptions {
  deep?: boolean;
  maxPages?: number;
  maxDepth?: number;
  chunkSize?: number;
  chunkOverlap?: number;
  force?: boolean;
  usePlaywright?: boolean;
}

export interface IngestSummary {
  processed: number;
  inserted: number;
  updated: number;
  skipped: number;
  failed: number;
  totalChunks: number;
  durationMs: number;
}

export interface EmbeddingProvider {
  readonly name: string;
  readonly dimensions: number;
  embed(texts: string[]): Promise<Float32Array[]>;
}
