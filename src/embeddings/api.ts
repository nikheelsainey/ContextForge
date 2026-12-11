import type { EmbeddingProvider } from '../types.js';

/**
 * Optional OpenAI-compatible embeddings provider using native Node.js fetch.
 */
export class OpenAIEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'openai-api';
  readonly dimensions = 1536;

  constructor(
    private readonly apiKey: string,
    private readonly model: string = 'text-embedding-3-small',
    private readonly baseUrl: string = 'https://api.openai.com/v1',
  ) {
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY is required when EMBEDDING_PROVIDER=openai');
    }
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    if (texts.length === 0) return [];

    const response = await fetch(`${this.baseUrl}/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ model: this.model, input: texts }),
    });

    if (!response.ok) {
      const errBody = await response.text();
      throw new Error(`Embedding API error (${response.status}): ${errBody}`);
    }

    const payload = (await response.json()) as {
      data: Array<{ index: number; embedding: number[] }>;
    };

    return payload.data
      .sort((a, b) => a.index - b.index)
      .map((item) => new Float32Array(item.embedding));
  }
}
