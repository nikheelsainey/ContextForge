# Local RAG Ingestion Pipeline

A clean ingestion pipeline separates fetching, boilerplate removal, deduplication, chunking, embedding generation, and vector indexing into independent stages.

Using SHA-256 content hashing avoids re-embedding unchanged documents when re-running crawls on documentation sites or local research folders.

Sentence-aware chunking with 10 to 15 percent overlap preserves context across boundaries so retrieval models do not lose key definitions.
