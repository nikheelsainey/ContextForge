import type { Logger } from 'pino';
import type { IngestOptions, RawDocument } from '../types.js';
import { ingestLocalPath } from './local.js';
import { ingestWeb } from './web.js';
import { ingestYouTube, isYouTubeUrl } from './youtube.js';

function isHttpUrl(target: string): boolean {
  try {
    const parsed = new URL(target);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function ingestTarget(
  target: string,
  options: IngestOptions,
  logger: Logger,
): Promise<RawDocument[]> {
  if (isYouTubeUrl(target)) {
    return ingestYouTube(target, logger);
  }

  if (isHttpUrl(target)) {
    return ingestWeb(
      target,
      {
        deep: Boolean(options.deep),
        maxPages: options.maxPages ?? 15,
        maxDepth: options.maxDepth ?? 2,
        usePlaywright: Boolean(options.usePlaywright),
      },
      logger,
    );
  }

  return ingestLocalPath(target, logger);
}
