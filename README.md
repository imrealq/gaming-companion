## Overview

```mermaid
flowchart TB
  subgraph Indexing["Indexing (pnpm sync)"]
    direction LR
    Wiki["Don't Starve Wiki"] --> Split["split into passages"] --> Embed["embed<br/>local Ollama"]
  end

  DB[("wiki.db")]

  subgraph Retrieval["Retrieval"]
    direction LR
    Search["search passages"]
    Page["read a page"]
  end

  subgraph Generation["Generation"]
    direction LR
    Question["player question"] --> LLM["LLM<br/>Ollama Cloud"] --> Card["answer card"]
  end

  Indexing --> DB
  DB --> Retrieval
  Retrieval -->|"wiki context"| Generation
```

## How it works

### Chunking

Each wiki page is converted to plain text and split by section heading. Long sections are split again into passages of up to 1,200 characters, with a 150-character overlap.

### Storage

One SQLite file, `wiki.db`, holds everything retrieval needs:

- `passages`: the text chunks
- `passages_fts`: keyword index (FTS5)
- `passage_vectors`: embeddings (sqlite-vec)

### Search

- **Now:** returns passages that contain every keyword in the query, read directly from `passages`.
- **Planned (hybrid search):** search by keyword in `passages_fts` and by meaning in `passage_vectors`, then merge both result lists into one ranking.

### LLM lookup

The LLM decides what to look up: `search_wiki` returns up to 5 passages, and `get_page` reads one page by title. It can do up to 4 lookup rounds before it must answer.

## Result

![Demo](docs/demo.gif)
