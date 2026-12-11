#!/usr/bin/env node
import fs from 'node:fs/promises';
import { Command } from 'commander';
import { loadConfig } from './config.js';
import { createEmbeddingProvider } from './embeddings/index.js';
import { createLogger } from './logger.js';
import { IngestionOrchestrator } from './pipeline/orchestrator.js';
import { openKnowledgeDatabase } from './storage/database.js';
import { KnowledgeRepository } from './storage/repository.js';

const program = new Command();

program
  .name('contextforge')
  .description('ContextForge — Local AI Knowledge Ingestion Engine (SQLite + sqlite-vec + Local Embeddings)')
  .version('1.0.0');

async function runIngest(
  target: string,
  opts: {
    deep?: boolean;
    maxPages?: string;
    maxDepth?: string;
    chunkSize?: string;
    chunkOverlap?: string;
    force?: boolean;
    playwright?: boolean;
    db?: string;
  },
) {
  const config = loadConfig({ dbPath: opts.db });
  const logger = createLogger(config.logLevel);
  const embedder = createEmbeddingProvider(config);
  const handle = openKnowledgeDatabase(config.dbPath, embedder.dimensions, logger);

  try {
    const repo = new KnowledgeRepository(handle);
    const orchestrator = new IngestionOrchestrator(config, repo, embedder, logger);
    const summary = await orchestrator.run(target, {
      deep: Boolean(opts.deep),
      maxPages: opts.maxPages ? Number(opts.maxPages) : 15,
      maxDepth: opts.maxDepth ? Number(opts.maxDepth) : 2,
      chunkSize: opts.chunkSize ? Number(opts.chunkSize) : config.defaultChunkSize,
      chunkOverlap: opts.chunkOverlap ? Number(opts.chunkOverlap) : config.defaultChunkOverlap,
      force: Boolean(opts.force),
      usePlaywright: Boolean(opts.playwright),
    });

    console.log('\nContextForge Ingestion Complete');
    console.table({
      processed: summary.processed,
      inserted: summary.inserted,
      updated: summary.updated,
      skipped: summary.skipped,
      failed: summary.failed,
      totalChunks: summary.totalChunks,
      durationMs: summary.durationMs,
    });
  } finally {
    handle.close();
  }
}

program
  .command('ingest', { isDefault: true })
  .description('Ingest a website URL, YouTube video, or local file/folder into the local AI index')
  .argument('<target>', 'URL, YouTube link, or local file/folder path')
  .option('--deep', 'Recursively crawl same-origin links for web URLs', false)
  .option('--max-pages <n>', 'Maximum pages to crawl in --deep mode', '15')
  .option('--max-depth <n>', 'Maximum link depth in --deep mode', '2')
  .option('--chunk-size <n>', 'Target chunk size in characters', '800')
  .option('--chunk-overlap <n>', 'Overlap between adjacent chunks in characters', '120')
  .option('--playwright', 'Force headless Chromium rendering for JS-heavy sites', false)
  .option('--force', 'Re-embed and overwrite even if content hash is unchanged', false)
  .option('--db <path>', 'Custom SQLite database path')
  .action(runIngest);

program
  .command('search')
  .description('Run semantic vector search across all ingested knowledge')
  .argument('<query>', 'Natural language query')
  .option('-k, --top-k <n>', 'Number of top matching chunks to return', '5')
  .option('--db <path>', 'Custom SQLite database path')
  .action(async (query: string, opts: { topK: string; db?: string }) => {
    const config = loadConfig({ dbPath: opts.db });
    const logger = createLogger(config.logLevel);
    const embedder = createEmbeddingProvider(config);
    const handle = openKnowledgeDatabase(config.dbPath, embedder.dimensions, logger);

    try {
      const repo = new KnowledgeRepository(handle);
      const [queryVec] = await embedder.embed([query]);
      const results = repo.searchSimilar(queryVec, Number(opts.topK));

      if (results.length === 0) {
        console.log('No indexed chunks found. Run `contextforge <url-or-folder>` first.');
        return;
      }

      for (const [idx, item] of results.entries()) {
        console.log(`\n[${idx + 1}] ${item.title} (score: ${item.score})`);
        console.log(`    Source: ${item.sourceUri} (chunk #${item.chunkIndex})`);
        console.log(`    ${item.content.slice(0, 320).replace(/\n/g, ' ')}${item.content.length > 320 ? '...' : ''}`);
      }
    } finally {
      handle.close();
    }
  });

program
  .command('list')
  .description('List all ingested documents in the local database')
  .option('--db <path>', 'Custom SQLite database path')
  .action((opts: { db?: string }) => {
    const config = loadConfig({ dbPath: opts.db });
    const logger = createLogger('silent');
    const handle = openKnowledgeDatabase(config.dbPath, 384, logger);
    try {
      const repo = new KnowledgeRepository(handle);
      const docs = repo.listDocuments();
      if (docs.length === 0) {
        console.log('Knowledge base is empty.');
        return;
      }
      console.table(
        docs.map((d) => ({
          id: d.id,
          type: d.sourceType,
          title: d.title.slice(0, 40),
          words: d.wordCount,
          chunks: d.chunkCount,
          updatedAt: d.updatedAt,
        })),
      );
    } finally {
      handle.close();
    }
  });

program
  .command('stats')
  .description('Show database statistics and active vector search backend')
  .option('--db <path>', 'Custom SQLite database path')
  .action((opts: { db?: string }) => {
    const config = loadConfig({ dbPath: opts.db });
    const logger = createLogger('silent');
    const handle = openKnowledgeDatabase(config.dbPath, 384, logger);
    try {
      const repo = new KnowledgeRepository(handle);
      console.table([repo.getStats()]);
    } finally {
      handle.close();
    }
  });

program
  .command('delete')
  .description('Delete an ingested document and its vector chunks by ID')
  .argument('<id>', 'Document ID from `contextforge list`')
  .option('--db <path>', 'Custom SQLite database path')
  .action((id: string, opts: { db?: string }) => {
    const config = loadConfig({ dbPath: opts.db });
    const logger = createLogger('silent');
    const handle = openKnowledgeDatabase(config.dbPath, 384, logger);
    try {
      const repo = new KnowledgeRepository(handle);
      const ok = repo.deleteDocument(Number(id));
      console.log(ok ? `Deleted document #${id}.` : `Document #${id} not found.`);
    } finally {
      handle.close();
    }
  });

program
  .command('export')
  .description('Export all indexed chunks as JSONL for downstream RAG pipelines')
  .option('-o, --out <file>', 'Write output to a file instead of stdout')
  .option('--db <path>', 'Custom SQLite database path')
  .action(async (opts: { out?: string; db?: string }) => {
    const config = loadConfig({ dbPath: opts.db });
    const logger = createLogger('silent');
    const handle = openKnowledgeDatabase(config.dbPath, 384, logger);
    try {
      const repo = new KnowledgeRepository(handle);
      const jsonl = repo.exportChunksJsonl();
      if (opts.out) {
        await fs.writeFile(opts.out, jsonl, 'utf8');
        console.log(`Exported chunks to ${opts.out}`);
      } else {
        console.log(jsonl);
      }
    } finally {
      handle.close();
    }
  });

program.parseAsync(process.argv).catch((err) => {
  console.error(err);
  process.exit(1);
});
