import path from 'node:path';
import { z } from 'zod';

const ConfigSchema = z.object({
  dbPath: z.string().default(path.resolve(process.cwd(), '.contextforge', 'knowledge.db')),
  embeddingProvider: z.enum(['local', 'openai', 'mock']).default('local'),
  localEmbeddingModel: z.string().default('Xenova/all-MiniLM-L6-v2'),
  openaiApiKey: z.string().optional(),
  openaiEmbeddingModel: z.string().default('text-embedding-3-small'),
  logLevel: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  defaultChunkSize: z.coerce.number().int().positive().default(800),
  defaultChunkOverlap: z.coerce.number().int().nonnegative().default(120),
});

export type AppConfig = z.infer<typeof ConfigSchema>;

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return ConfigSchema.parse({
    dbPath: overrides.dbPath ?? process.env.CONTEXTFORGE_DB,
    embeddingProvider: overrides.embeddingProvider ?? process.env.EMBEDDING_PROVIDER,
    localEmbeddingModel: overrides.localEmbeddingModel ?? process.env.LOCAL_EMBEDDING_MODEL,
    openaiApiKey: overrides.openaiApiKey ?? process.env.OPENAI_API_KEY,
    openaiEmbeddingModel: overrides.openaiEmbeddingModel ?? process.env.OPENAI_EMBEDDING_MODEL,
    logLevel: overrides.logLevel ?? process.env.LOG_LEVEL,
    defaultChunkSize: overrides.defaultChunkSize,
    defaultChunkOverlap: overrides.defaultChunkOverlap,
  });
}
