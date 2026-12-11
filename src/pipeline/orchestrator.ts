import type { Logger } from 'pino';
import type { AppConfig } from '../config.js';
import { ingestTarget } from '../ingesters/index.js';
import { chunkText } from '../processing/chunker.js';
import { cleanDocument } from '../processing/cleaner.js';
import type { KnowledgeRepository } from '../storage/repository.js';
import type { EmbeddingProvider, IngestOptions, IngestSummary } from '../types.js';

export class IngestionOrchestrator {
  constructor(
    private readonly config: AppConfig,
    private readonly repo: KnowledgeRepository,
    private readonly embedder: EmbeddingProvider,
    private readonly logger: Logger,
  ) {}

  async run(target: string, options: IngestOptions = {}): Promise<IngestSummary> {
    const started = Date.now();
    const summary: IngestSummary = {
      processed: 0,
      inserted: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
      totalChunks: 0,
      durationMs: 0,
    };

    const rawDocs = await ingestTarget(target, options, this.logger);

    for (const raw of rawDocs) {
      summary.processed += 1;
      try {
        const cleaned = cleanDocument(raw);
        if (!cleaned.content) {
          summary.skipped += 1;
          continue;
        }

        const existing = this.repo.findDocumentHash(cleaned.sourceUri);
        if (existing && existing.contentHash === cleaned.contentHash && !options.force) {
          this.logger.info({ sourceUri: cleaned.sourceUri }, 'Unchanged content; skipping');
          summary.skipped += 1;
          continue;
        }

        const chunks = chunkText(
          cleaned.content,
          {
            chunkSize: options.chunkSize ?? this.config.defaultChunkSize,
            chunkOverlap: options.chunkOverlap ?? this.config.defaultChunkOverlap,
          },
          {
            sourceUri: cleaned.sourceUri,
            sourceType: cleaned.sourceType,
            title: cleaned.title,
          },
        );

        if (chunks.length === 0) {
          summary.skipped += 1;
          continue;
        }

        this.logger.info(
          { sourceUri: cleaned.sourceUri, chunks: chunks.length, provider: this.embedder.name },
          'Generating embeddings',
        );

        const embeddings = await this.embedder.embed(chunks.map((c) => c.content));
        const result = this.repo.upsertDocumentWithChunks(cleaned, chunks, embeddings);

        if (result.status === 'inserted') summary.inserted += 1;
        else summary.updated += 1;
        summary.totalChunks += chunks.length;
      } catch (err) {
        summary.failed += 1;
        this.logger.error({ sourceUri: raw.sourceUri, err }, 'Failed to process document');
      }
    }

    summary.durationMs = Date.now() - started;
    return summary;
  }
}
