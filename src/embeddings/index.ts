import type { AppConfig } from '../config.js';
import type { EmbeddingProvider } from '../types.js';
import { OpenAIEmbeddingProvider } from './api.js';
import { LocalTransformersProvider } from './local.js';

/**
 * Deterministic bag-of-trigrams hash embedder for instant offline unit tests.
 */
export class MockEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'mock-hash';
  readonly dimensions = 384;

  async embed(texts: string[]): Promise<Float32Array[]> {
    return texts.map((text) => {
      const vec = new Float32Array(this.dimensions);
      const lower = text.toLowerCase();
      for (let i = 0; i < lower.length - 2; i += 1) {
        const hash =
          (lower.charCodeAt(i) * 31 + lower.charCodeAt(i + 1) * 17 + lower.charCodeAt(i + 2)) %
          this.dimensions;
        vec[hash] += 1;
      }
      let norm = 0;
      for (let i = 0; i < vec.length; i += 1) norm += vec[i] * vec[i];
      norm = Math.sqrt(norm) || 1;
      for (let i = 0; i < vec.length; i += 1) vec[i] /= norm;
      return vec;
    });
  }
}

export function createEmbeddingProvider(config: AppConfig): EmbeddingProvider {
  if (config.embeddingProvider === 'mock') {
    return new MockEmbeddingProvider();
  }
  if (config.embeddingProvider === 'openai') {
    return new OpenAIEmbeddingProvider(config.openaiApiKey ?? '', config.openaiEmbeddingModel);
  }
  return new LocalTransformersProvider(config.localEmbeddingModel);
}
