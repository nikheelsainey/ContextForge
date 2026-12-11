import fs from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import type { Logger } from 'pino';
import type { RawDocument } from '../types.js';

const SUPPORTED_EXTENSIONS = new Set(['.md', '.mdx', '.txt', '.html', '.htm', '.pdf', '.json']);
const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', '.contextforge', '.next']);

async function collectFiles(targetPath: string): Promise<string[]> {
  const stat = await fs.stat(targetPath);
  if (stat.isFile()) {
    return [targetPath];
  }

  const entries = await fs.readdir(targetPath, { withFileTypes: true });
  const results: string[] = [];

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const nested = await collectFiles(path.join(targetPath, entry.name));
      results.push(...nested);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (SUPPORTED_EXTENSIONS.has(ext)) {
        results.push(path.join(targetPath, entry.name));
      }
    }
  }

  return results;
}

async function extractFileContent(filePath: string): Promise<{ title: string; content: string; ext: string }> {
  const ext = path.extname(filePath).toLowerCase();
  const baseTitle = path.basename(filePath, ext);

  if (ext === '.pdf') {
    const pdfParseModule = await import('pdf-parse');
    const pdfParse = pdfParseModule.default ?? pdfParseModule;
    const buffer = await fs.readFile(filePath);
    const parsed = await pdfParse(buffer);
    return { title: baseTitle, content: parsed.text ?? '', ext };
  }

  const raw = await fs.readFile(filePath, 'utf8');

  if (ext === '.html' || ext === '.htm') {
    const $ = cheerio.load(raw);
    $('script, style, nav, footer, aside').remove();
    return {
      title: $('title').text().trim() || baseTitle,
      content: $('body').text().trim(),
      ext,
    };
  }

  if (ext === '.json') {
    try {
      const parsed = JSON.parse(raw);
      return { title: baseTitle, content: JSON.stringify(parsed, null, 2), ext };
    } catch {
      return { title: baseTitle, content: raw, ext };
    }
  }

  // Markdown / plain text: prefer first H1 as title if present
  const h1Match = raw.match(/^#\s+(.+)$/m);
  return {
    title: h1Match ? h1Match[1].trim() : baseTitle,
    content: raw,
    ext,
  };
}

export async function ingestLocalPath(targetPath: string, logger: Logger): Promise<RawDocument[]> {
  const resolved = path.resolve(targetPath);
  const files = await collectFiles(resolved);
  logger.info({ target: resolved, fileCount: files.length }, 'Scanning local files');

  const documents: RawDocument[] = [];

  for (const filePath of files) {
    try {
      const { title, content, ext } = await extractFileContent(filePath);
      if (!content.trim()) continue;
      documents.push({
        sourceUri: filePath,
        sourceType: 'file',
        title,
        rawContent: content,
        metadata: {
          extension: ext,
          fileName: path.basename(filePath),
        },
      });
    } catch (err) {
      logger.error({ filePath, err }, 'Failed to read local file');
    }
  }

  return documents;
}
