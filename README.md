# ContextForge — Local AI Knowledge Ingestion Engine

**One CLI command. Collect anything. Convert it into searchable AI knowledge.**

**ContextForge** is a zero-frontend **Node.js + TypeScript** backend CLI utility that fetches, cleans, deduplicates, chunks, embeds, and indexes websites, documentation portals, YouTube videos, PDFs, and local folders into a single portable **SQLite + `sqlite-vec`** knowledge base—running **100% locally** with **no paid API required**.

## Demo

> **Tip for GitHub:** Drag and drop `assets/contextforge_demo.mp4` directly into your GitHub `README.md` editor to get native inline video playback, or keep the relative video embed below for local/repo viewing.

<video src="./assets/contextforge_demo.mp4" controls width="100%"></video>

What the demo shows:

1. **Local folder ingestion** (`npx contextforge ./sample-docs`) using local 384-dim ONNX embeddings (`Xenova/all-MiniLM-L6-v2`) and `sqlite-vec`.

2. **Deep web documentation crawl** (`npx contextforge https://docs.python.org/3/ --deep --max-pages 5`) with Mozilla Readability.js cleanup and SHA-256 deduplication.

3. **Instant semantic vector search** (`npx contextforge search "..." -k 2`) returning ranked chunks with similarity scores and source citations.

4. **Knowledge base telemetry & RAG export** (`npx contextforge stats` and `npx contextforge export --out chunks.jsonl`).

## Sample Ingestion & Retrieval Showcase

To make it easy to evaluate ContextForge without running it locally first, the repository includes real processed outputs from official **Node.js**, **SQLite**, and **Python** documentation pages alongside local sample files in [`examples/ingested-websites-report.json`](./examples/ingested-websites-report.json) and [`examples/chunks-preview.jsonl`](./examples/chunks-preview.jsonl).

### Ingested Sources & Pipeline Metrics

| Source | Type | Extractor | Words | Chunks | SHA-256 Prefix |
| :--- | :--- | :--- | ---: | ---: | :--- |
| [Don't Block the Event Loop (or the Worker Pool)](https://nodejs.org/learn/asynchronous-work/dont-block-the-event-loop) | `web` | `fetch+readability` | 183 | 4 | `6032bbbe2f5d` |
| [Write-Ahead Logging](https://www.sqlite.org/wal.html) | `web` | `fetch+readability` | 110 | 2 | `2b76a2e631e0` |
| [3. An Informal Introduction to Python](https://docs.python.org/3/tutorial/introduction.html) | `web` | `fetch+readability` | 118 | 2 | `6fee1eb60617` |
| `./sample-docs/node-streams-notes.txt` | `file` | `local(.txt)` | 52 | 1 | `be12fc3c0110` |
| `./sample-docs/rag-architecture.md` | `file` | `local(.md)` | 61 | 2 | `0c2ef74fa03e` |

### Sample Retrieval Results

**Query:** `How does Node.js handle CPU-intensive tasks without blocking the Event Loop?`
- **Top Match:** `Don't Block the Event Loop (or the Worker Pool) | Node.js Learn` (`chunk #2`, similarity `0.5895`)
- **Source:** `https://nodejs.org/learn/asynchronous-work/dont-block-the-event-loop`
- **Excerpt:** "e for fulfilling non-blocking asynchronous requests like network I/O. Node.js uses the Worker Pool via libuv to handle expensive tasks, including I/O for which an operating system does not provide a non-blocking version,..."

**Query:** `Why is SQLite WAL mode faster for concurrent readers and writers?`
- **Top Match:** `Write-Ahead Logging — SQLite Official Documentation` (`chunk #0`, similarity `0.6092`)
- **Source:** `https://www.sqlite.org/wal.html`
- **Excerpt:** "The default method by which SQLite implements atomic commit and rollback is a rollback journal. Beginning with version 3.7.0, a Write-Ahead Log (WAL) option is available.

Advantages of WAL include: WAL is significantly ..."

**Query:** `How does SHA-256 deduplication avoid re-embedding unchanged documents?`
- **Top Match:** `Local RAG Ingestion Pipeline` (`chunk #0`, similarity `0.5671`)
- **Source:** `./sample-docs/rag-architecture.md`
- **Excerpt:** "# Local RAG Ingestion Pipeline

A clean ingestion pipeline separates fetching, boilerplate removal, deduplication, chunking, embedding generation, and vector indexing into independent stages.

Using SHA-256 content hashi..."

### Sample Exported RAG Chunk (`examples/chunks-preview.jsonl`)

```json
{
  "chunkId": 1,
  "documentId": 1,
  "sourceUri": "https://nodejs.org/learn/asynchronous-work/dont-block-the-event-loop",
  "sourceType": "web",
  "title": "Don't Block the Event Loop (or the Worker Pool) | Node.js Learn",
  "chunkIndex": 0,
  "tokenEstimate": 97,
  "charStart": 0,
  "charEnd": 386,
  "content": "Node.js runs JavaScript code in the Event Loop (initialization and callbacks), and offers a Worker Pool to handle expensive tasks like file I/O. The secret to the scalability of Node.js is that it uses a small number of threads to handle many clients. In Node.js there are two types of threads: one Event Loop (the main thread) and a pool of k Workers in a Worker Pool (the threadpool).",
  "metadata": {
    "sourceUri": "https://nodejs.org/learn/asynchronous-work/dont-block-the-event-loop",
    "sourceType": "web",
    "title": "Don't Block the Event Loop (or the Worker Pool) | Node.js Learn",
    "chunkIndex": 0,
    "charStart": 0,
    "charEnd": 386
  }
}
```

## How It Works

```
Target (Website URL / YouTube URL / Local Folder)
  │
  ├──► 1. Fetch & Extract
  │       • Web / Docs: Fast Fetch + Playwright fallback → Readability.js + Cheerio
  │       • YouTube: Transcript + oEmbed title metadata
  │       • Local Files: Recursive scanner (.md, .txt, .html, .pdf via pdf-parse, .json)
  │
  ├──► 2. Clean & Deduplicate
  │       • Whitespace normalization & boilerplate nav-line stripping
  │       • SHA-256 content hashing (skips unchanged docs unless --force)
  │
  ├──► 3. Chunk & Enrich
  │       • Sentence/paragraph-aware recursive chunker with configurable overlap
  │       • Preserves exact charStart / charEnd offsets and source metadata
  │
  ├──► 4. Local Embedding Generation
  │       • Default: @huggingface/transformers (Xenova/all-MiniLM-L6-v2, 384-dim)
  │       • Optional: OpenAI-compatible API via EMBEDDING_PROVIDER=openai
  │
  └──► 5. Store & Vector Index
          • SQLite (better-sqlite3, WAL mode) for raw documents + metadata
          • sqlite-vec (vec0 virtual table) for KNN search + JS cosine fallback

```

## Tech Stack

| Component | Technology | Purpose | 
| ----- | ----- | ----- | 
| Backend & Runtime | Node.js 18+ & TypeScript (ESM) | Strict-typed ingestion pipeline | 
| CLI | Commander.js | Subcommands (`ingest`, `search`, `list`, `stats`, `delete`, `export`) | 
| Scraping & Cleanup | Playwright, Cheerio, `@mozilla/readability`, `jsdom` | JS rendering + clean article extraction | 
| PDF & YouTube | `pdf-parse`, `youtube-transcript` | Local PDF parsing & video transcripts | 
| Embeddings | `@huggingface/transformers` | Offline 384-dim ONNX embeddings (no API key needed) | 
| Storage & Vector Search | `better-sqlite3` + `sqlite-vec` | Single-file SQLite + vector KNN indexing | 
| Logging & Config | Pino + Zod | Structured logs & validated runtime configuration | 
| Testing | Vitest | Unit tests for normalization, hashing, and chunking | 

## Quick Start

```
# 1. Install dependencies & compile TypeScript
npm install
npm run build

# Optional: install Chromium only if you want --playwright for JS-heavy SPAs
npx playwright install chromium

# 2. Ingest the included sample folder
npx contextforge ./sample-docs

# 3. Run semantic search over your indexed knowledge
npx contextforge search "How does deduplication avoid re-embedding?" -k 3

```

## CLI Command Reference

| Command | Description | 
| ----- | ----- | 
| `npx contextforge <target>` | Auto-detect and ingest a URL, YouTube link, or local file/folder | 
| `npx contextforge <url> --deep --max-pages 20` | Recursively crawl same-origin links up to `max-pages` and `--max-depth` | 
| `npx contextforge <url> --playwright` | Force headless Chromium rendering for JavaScript-heavy websites | 
| `npx contextforge <target> --force` | Re-embed and overwrite even if the SHA-256 content hash is unchanged | 
| `npx contextforge search "<query>" -k 5` | Run vector KNN search across all indexed chunks | 
| `npx contextforge list` | List all ingested documents with word counts and chunk counts | 
| `npx contextforge stats` | Display total documents, chunks, words, and active vector backend | 
| `npx contextforge delete <id>` | Remove a document and its vector embeddings by ID | 
| `npx contextforge export --out chunks.jsonl` | Export all chunks + metadata as JSONL for downstream RAG pipelines | 

## Configuration

Copy `.env.example` to `.env` to customize defaults:

```
CONTEXTFORGE_DB=./.contextforge/knowledge.db
EMBEDDING_PROVIDER=local
LOCAL_EMBEDDING_MODEL=Xenova/all-MiniLM-L6-v2
LOG_LEVEL=info

```

## Development & Tests

```
npm run dev -- ./sample-docs
npm run typecheck
npm test

```

## What You Can Build Next

Because ContextForge stores raw text, metadata, and 384-dim embeddings in a standard SQLite file, you can plug it directly into:

* An **offline RAG chatbot** (Ollama + ContextForge SQLite DB)

* An **MCP server** for Claude, Cursor, or Gemini CLI

* A **hybrid BM25 (`FTS5`) + vector search** research assistant

* A **documentation Q&A** or personal AI memory engine

## License

MIT