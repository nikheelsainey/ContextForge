import type { EmbeddingProvider } from '../types.js';

type FeatureExtractionPipeline = (
  inputs: string | string[],
  options?: { pooling?: 'mean' | 'cls' | 'none'; normalize?: boolean },
) => Promise<{ data: Float32Array; dims: number[] }>;

/**
 * Fully local, zero-API-key embedding provider powered by Transformers.js (ONNX).
 * Default model: Xenova/all-MiniLM-L6-v2 (384 dimensions).
 */
export class LocalTransformersProvider implements EmbeddingProvider {
  readonly name = 'local-transformers';
  readonly dimensions = 384;
  private extractorPromise: Promise<FeatureExtractionPipeline> | null = null;

  constructor(private readonly modelName: string = 'Xenova/all-MiniLM-L6-v2') {}

  private async getExtractor(): Promise<FeatureExtractionPipeline> {
    if (!this.extractorPromise) {
      this.extractorPromise = (async () => {
        const { pipeline } = await import('@huggingface/transformers');
        return (await pipeline('feature-extraction', this.modelName)) as unknown as FeatureExtractionPipeline;
      })();
    }
    return this.extractorPromise;
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    if (texts.length === 0) return [];
    const extractor = await this.getExtractor();
    const vectors: Float32Array[] = [];

    for (const text of texts) {
      const output = await extractor(text, { pooling: 'mean', normalize: true });
      vectors.push(new Float32Array(output.data));
    }

    return vectors;
  }
}
