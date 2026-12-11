import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import * as sqliteVec from 'sqlite-vec';
import type { Logger } from 'pino';

export interface DatabaseHandle {
  db: Database.Database;
  hasSqliteVec: boolean;
  dimensions: number;
  close: () => void;
}

export function openKnowledgeDatabase(
  dbPath: string,
  dimensions: number,
  logger: Logger,
): DatabaseHandle {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  let hasSqliteVec = false;
  try {
    sqliteVec.load(db);
    hasSqliteVec = true;
  } catch (err) {
    logger.warn({ err }, 'sqlite-vec native extension unavailable; using JS cosine fallback');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_uri TEXT NOT NULL UNIQUE,
      source_type TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      word_count INTEGER NOT NULL,
      metadata_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS chunks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER NOT NULL,
      chunk_index INTEGER NOT NULL,
      content TEXT NOT NULL,
      token_estimate INTEGER NOT NULL,
      char_start INTEGER NOT NULL,
      char_end INTEGER NOT NULL,
      embedding BLOB NOT NULL,
      metadata_json TEXT NOT NULL,
      FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chunks_document_id ON chunks(document_id);
    CREATE INDEX IF NOT EXISTS idx_documents_hash ON documents(content_hash);
  `);

  if (hasSqliteVec) {
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS chunk_vectors USING vec0(
        chunk_id INTEGER PRIMARY KEY,
        embedding float[${dimensions}]
      );
    `);
  }

  return {
    db,
    hasSqliteVec,
    dimensions,
    close: () => db.close(),
  };
}
