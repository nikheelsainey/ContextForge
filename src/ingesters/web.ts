import * as cheerio from 'cheerio';
import { Readability } from '@mozilla/readability';
import { JSDOM } from 'jsdom';
import type { Logger } from 'pino';
import type { RawDocument } from '../types.js';

export interface WebIngestOptions {
  deep: boolean;
  maxPages: number;
  maxDepth: number;
  usePlaywright: boolean;
  delayMs?: number;
}

function extractReadableContent(html: string, url: string): { title: string; text: string; links: string[] } {
  const $ = cheerio.load(html);
  const links: string[] = [];

  $('a[href]').each((_, el) => {
    const href = $(el).attr('href');
    if (!href) return;
    try {
      const resolved = new URL(href, url);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        resolved.hash = '';
        links.push(resolved.toString());
      }
    } catch {
      // Ignore malformed hrefs
    }
  });

  // Primary extraction via Mozilla Readability.js (strips nav, ads, sidebars)
  const dom = new JSDOM(html, { url });
  const reader = new Readability(dom.window.document);
  const article = reader.parse();

  if (article?.textContent && article.textContent.trim().length > 80) {
    return {
      title: article.title?.trim() || $('title').text().trim() || url,
      text: article.textContent,
      links,
    };
  }

  // Fallback: Cheerio boilerplate removal
  $('script, style, nav, header, footer, aside, noscript, iframe, svg, form').remove();
  const fallbackText = ($('main').text() || $('article').text() || $('body').text() || '').trim();

  return {
    title: $('title').text().trim() || url,
    text: fallbackText,
    links,
  };
}

async function fetchHtmlFast(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'ContextForge/1.0 (+https://github.com/contextforge)',
      Accept: 'text/html,application/xhtml+xml',
    },
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${url}`);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
    throw new Error(`Unsupported content-type "${contentType}" at ${url}`);
  }

  return response.text();
}

async function fetchHtmlWithPlaywright(url: string): Promise<string> {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30_000 });
    return await page.content();
  } finally {
    await browser.close();
  }
}

export async function ingestWeb(
  startUrl: string,
  options: WebIngestOptions,
  logger: Logger,
): Promise<RawDocument[]> {
  const origin = new URL(startUrl).origin;
  const visited = new Set<string>();
  const queue: Array<{ url: string; depth: number }> = [{ url: startUrl, depth: 0 }];
  const documents: RawDocument[] = [];
  const maxPages = options.deep ? Math.max(1, options.maxPages) : 1;
  const maxDepth = options.deep ? Math.max(0, options.maxDepth) : 0;
  const delayMs = options.delayMs ?? 250;

  while (queue.length > 0 && documents.length < maxPages) {
    const current = queue.shift()!;
    if (visited.has(current.url)) continue;
    visited.add(current.url);

    try {
      logger.info({ url: current.url, depth: current.depth }, 'Fetching web page');
      let html: string;

      if (options.usePlaywright) {
        html = await fetchHtmlWithPlaywright(current.url);
      } else {
        try {
          html = await fetchHtmlFast(current.url);
        } catch (fastErr) {
          logger.warn({ url: current.url, err: fastErr }, 'Fast fetch failed; retrying with Playwright');
          html = await fetchHtmlWithPlaywright(current.url);
        }
      }

      const { title, text, links } = extractReadableContent(html, current.url);
      if (text.trim().length > 0) {
        documents.push({
          sourceUri: current.url,
          sourceType: 'web',
          title,
          rawContent: text,
          metadata: {
            origin,
            crawlDepth: current.depth,
            extractor: options.usePlaywright ? 'playwright+readability' : 'fetch+readability',
          },
        });
      }

      if (options.deep && current.depth < maxDepth) {
        for (const link of links) {
          if (visited.has(link)) continue;
          if (new URL(link).origin !== origin) continue;
          queue.push({ url: link, depth: current.depth + 1 });
        }
      }

      if (queue.length > 0 && documents.length < maxPages && delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    } catch (err) {
      logger.error({ url: current.url, err }, 'Failed to ingest web page');
    }
  }

  return documents;
}
