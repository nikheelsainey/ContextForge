import { YoutubeTranscript } from 'youtube-transcript';
import type { Logger } from 'pino';
import type { RawDocument } from '../types.js';

export function isYouTubeUrl(input: string): boolean {
  try {
    const url = new URL(input);
    const host = url.hostname.replace(/^www\./, '');
    return host === 'youtube.com' || host === 'youtu.be' || host === 'm.youtube.com';
  } catch {
    return false;
  }
}

async function fetchYouTubeTitle(url: string): Promise<string> {
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
    const res = await fetch(oembedUrl, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return url;
    const data = (await res.json()) as { title?: string; author_name?: string };
    return data.title ? `${data.title}${data.author_name ? ` — ${data.author_name}` : ''}` : url;
  } catch {
    return url;
  }
}

export async function ingestYouTube(url: string, logger: Logger): Promise<RawDocument[]> {
  logger.info({ url }, 'Fetching YouTube transcript');
  const [title, segments] = await Promise.all([
    fetchYouTubeTitle(url),
    YoutubeTranscript.fetchTranscript(url),
  ]);

  if (!segments || segments.length === 0) {
    throw new Error(`No transcript available for YouTube video: ${url}`);
  }

  const transcript = segments
    .map((seg) => seg.text.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ');

  return [
    {
      sourceUri: url,
      sourceType: 'youtube',
      title,
      rawContent: transcript,
      metadata: {
        segmentCount: segments.length,
        durationSec: Math.round(
          (segments[segments.length - 1]?.offset ?? 0) / 1000 +
            (segments[segments.length - 1]?.duration ?? 0) / 1000,
        ),
      },
    },
  ];
}
