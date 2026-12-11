import type { CleanedDocument, SearchResult, StoredDocument, TextChunk } from '../types.js';
import type { DatabaseHandle } from './database.js';

function float32ToBuffer(vec: Float32Array): Buffer {
  return Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength);
}

function bufferToFloat32(buf: Buffer): Float32Array {
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export class KnowledgeRepository {
  constructor(private readonly handle: DatabaseHandle) {}

  findDocumentHash(sourceUri: string): { id: number; contentHash: string } | null {
    const row = this.handle.db
      .prepare('SELECT id, content_hash FROM documents WHERE source_uri = ?')
      .get(sourceUri) as { id: number; content_hash: string } | undefined;

    return row ? { id: row.id, contentHash: row.content_hash } : null;
  }

  upsertDocumentWithChunks(
    doc: CleanedDocument,
    chunks: TextChunk[],
    embeddings: Float32Array[],
  ): { status: 'inserted' | 'updated'; documentId: number } {
    const db = this.handle.db;

    const tx = db.transaction(() => {
      const existing = this.findDocumentHash(doc.sourceUri);
      let documentId: number;
      let status: 'inserted' | 'updated';

      if (existing) {
        documentId = existing.id;
        status = 'updated';

        if (this.handle.hasSqliteVec) {
          db.prepare(
            'DELETE FROM chunk_vectors WHERE chunk_id IN (SELECT id FROM chunks WHERE document_id = ?)',
          ).run(documentId);
        }
        db.prepare('DELETE FROM chunks WHERE document_id = ?').run(documentId);

        db.prepare(`
          UPDATE documents
          SET source_type = ?, title = ?, content = ?, content_hash = ?, word_count = ?, metadata_json = ?, updated_at = datetime('now')
          WHERE id = ?
        `).run(
          doc.sourceType,
          doc.title,
          doc.content,
          doc.contentHash,
          doc.wordCount,
          JSON.stringify(doc.metadata),
          documentId,
        );
      } else {
        status = 'inserted';
        const info = db
          .prepare(`
            INSERT INTO documents (source_uri, source_type, title, content, content_hash, word_count, metadata_json)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `)
          .run(
            doc.sourceUri,
            doc.sourceType,
            doc.title,
            doc.content,
            doc.contentHash,
            doc.wordCount,
            JSON.stringify(doc.metadata),
          );
        documentId = Number(info.lastInsertRowid);
      }

      const insertChunk = db.prepare(`
        INSERT INTO chunks (document_id, chunk_index, content, token_estimate, char_start, char_end, embedding, metadata_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const insertVec = this.handle.hasSqliteVec
        ? db.prepare('INSERT INTO chunk_vectors (chunk_id, embedding) VALUES (?, ?)')
        : null;

      for (let i = 0; i < chunks.length; i += 1) {
        const chunk = chunks[i];
        const vecBuf = float32ToBuffer(embeddings[i]);
        const chunkInfo = insertChunk.run(
          documentId,
          chunk.chunkIndex,
          chunk.content,
          chunk.tokenEstimate,
          chunk.charStart,
          chunk.charEnd,
          vecBuf,
          JSON.stringify(chunk.metadata),
        );

        if (insertVec) {
          insertVec.run(BigInt(chunkInfo.lastInsertRowid), vecBuf);
        }
      }

      return { status, documentId };
    });

    return tx();
  }

  searchSimilar(queryVector: Float32Array, topK: number = 5): SearchResult[] {
    const db = this.handle.db;

    if (this.handle.hasSqliteVec) {
      const rows = db
        .prepare(`
          SELECT
            v.chunk_id AS chunkId,
            v.distance AS distance,
            c.document_id AS documentId,
            c.chunk_index AS chunkIndex,
            c.content AS content,
            c.metadata_json AS metadataJson,
            d.source_uri AS sourceUri,
            d.source_type AS sourceType,
            d.title AS title
          FROM chunk_vectors v
          JOIN chunks c ON c.id = v.chunk_id
          JOIN documents d ON d.id = c.document_id
          WHERE v.embedding MATCH ? AND k = ?
          ORDER BY v.distance ASC
        `)
        .all(float32ToBuffer(queryVector), topK) as Array<{
        chunkId: number;
        distance: number;
        documentId: number;
        chunkIndex: number;
        content: string;
        metadataJson: string;
        sourceUri: string;
        sourceType: 'web' | 'youtube' | 'file';
        title: string;
      }>;

      return rows.map((row) => ({
        chunkId: row.chunkId,
        documentId: row.documentId,
        sourceUri: row.sourceUri,
        sourceType: row.sourceType,
        title: row.title,
        chunkIndex: row.chunkIndex,
        content: row.content,
        score: Number((1 / (1 + row.distance)).toFixed(4)),
        metadata: JSON.parse(row.metadataJson),
      }));
    }

    // Fallback JS cosine similarity scan when sqlite-vec is unavailable
    const allRows = db
      .prepare(`
        SELECT
          c.id AS chunkId,
          c.document_id AS documentId,
          c.chunk_index AS chunkIndex,
          c.content AS content,
          c.embedding AS embedding,
          c.metadata_json AS metadataJson,
          d.source_uri AS sourceUri,
          d.source_type AS sourceType,
          d.title AS title
        FROM chunks c
        JOIN documents d ON d.id = c.document_id
      `)
      .all() as Array<{
      chunkId: number;
      documentId: number;
      chunkIndex: number;
      content: string;
      embedding: Buffer;
      metadataJson: string;
      sourceUri: string;
      sourceType: 'web' | 'youtube' | 'file';
      title: string;
    }>;

    return allRows
      .map((row) => ({
        chunkId: row.chunkId,
        documentId: row.documentId,
        sourceUri: row.sourceUri,
        sourceType: row.sourceType,
        title: row.title,
        chunkIndex: row.chunkIndex,
        content: row.content,
        score: Number(cosineSimilarity(queryVector, bufferToFloat32(row.embedding)).toFixed(4)),
        metadata: JSON.parse(row.metadataJson),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  listDocuments(): StoredDocument[] {
    const rows = this.handle.db
      .prepare(`
        SELECT
          d.id,
          d.source_uri AS sourceUri,
          d.source_type AS sourceType,
          d.title,
          d.content_hash AS contentHash,
          d.word_count AS wordCount,
          d.created_at AS createdAt,
          d.updated_at AS updatedAt,
          d.metadata_json AS metadataJson,
          COUNT(c.id) AS chunkCount
        FROM documents d
        LEFT JOIN chunks c ON c.document_id = d.id
        GROUP BY d.id
        ORDER BY d.updated_at DESC
      `)
      .all() as Array<{
      id: number;
      sourceUri: string;
      sourceType: 'web' | 'youtube' | 'file';
      title: string;
      contentHash: string;
      wordCount: number;
      createdAt: string;
      updatedAt: string;
      metadataJson: string;
      chunkCount: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      sourceUri: r.sourceUri,
      sourceType: r.sourceType,
      title: r.title,
      contentHash: r.contentHash,
      wordCount: r.wordCount,
      chunkCount: r.chunkCount,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      metadata: JSON.parse(r.metadataJson),
    }));
  }

  deleteDocument(id: number): boolean {
    const db = this.handle.db;
    const tx = db.transaction(() => {
      if (this.handle.hasSqliteVec) {
        db.prepare(
          'DELETE FROM chunk_vectors WHERE chunk_id IN (SELECT id FROM chunks WHERE document_id = ?)',
        ).run(id);
      }
      const res = db.prepare('DELETE FROM documents WHERE id = ?').run(id);
      return res.changes > 0;
    });
    return tx();
  }

  getStats(): {
    documents: number;
    chunks: number;
    totalWords: number;
    vectorBackend: string;
  } {
    const docStats = this.handle.db
      .prepare('SELECT COUNT(*) AS count, COALESCE(SUM(word_count), 0) AS words FROM documents')
      .get() as { count: number; words: number };
    const chunkStats = this.handle.db
      .prepare('SELECT COUNT(*) AS count FROM chunks')
      .get() as { count: number };

    return {
      documents: docStats.count,
      chunks: chunkStats.count,
      totalWords: docStats.words,
      vectorBackend: this.handle.hasSqliteVec ? 'sqlite-vec (vec0)' : 'js-cosine-fallback',
    };
  }

  exportChunksJsonl(): string {
    const rows = this.handle.db
      .prepare(`
        SELECT
          c.id AS chunkId,
          c.chunk_index AS chunkIndex,
          c.content,
          c.token_estimate AS tokenEstimate,
          c.metadata_json AS metadataJson,
          d.source_uri AS sourceUri,
          d.source_type AS sourceType,
          d.title
        FROM chunks c
        JOIN documents d ON d.id = c.document_id
        ORDER BY d.id ASC, c.chunk_index ASC
      `)
      .all() as Array<{
      chunkId: number;
      chunkIndex: number;
      content: string;
      tokenEstimate: number;
      metadataJson: string;
      sourceUri: string;
      sourceType: string;
      title: string;
    }>;

    return rows
      .map((row) =>
        JSON.stringify({
          chunkId: row.chunkId,
          sourceUri: row.sourceUri,
          sourceType: row.sourceType,
          title: row.title,
          chunkIndex: row.chunkIndex,
          tokenEstimate: row.tokenEstimate,
          content: row.content,
          metadata: JSON.parse(row.metadataJson),
        }),
      )
      .join('\n');
  }
}
