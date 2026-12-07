# Fortune Poem Interpreter

**A private, bilingual guide to Bangka Lungshan Temple's Guanyin 100 Fortune Poems.**

Fortune Poem Interpreter helps a visitor understand a temple poem without queueing at an interpretation desk or sharing a private question with a stranger. The visitor selects a verified poem, optionally writes a question, and receives a Chinese or English cultural reading with the source passages used, an allusion explanation, and reflection prompts. Visitors can also create a collectible digital poem card.

> This project is a cultural-learning and reflection tool, not a divination service or an official temple translation. The visitor makes the final interpretation and decision.

## How it works

The interface is a staged single-page app (hash routes, so the browser Back button works and the chosen lot is kept).

| Page | Route | What happens | Calls OpenAI? |
|---|---|---|---|
| 01 Landing | `#/` | Chinese/English switch, project intro, two entries by purpose: *Interpret my fortune poem* or *Explore Taiwanese temple culture*. | No |
| Explore | `#/culture` | Bamboo lot, mended mirror and moon-block cards, then browse or explore at random. | No |
| 02 Selection | `#/select` | Search by number/title/verse, browse by range. Nothing is preselected; a lot is used only after **Confirm**. The CSS bamboo-tube random draw is labelled as cultural learning, not a religious draw. | No |
| 03 Cultural reading | `#/poem/N` | Database-only reading: original verse (each line clickable for its note), clickable title/figure/lexical terms, and tabs for meaning, line by line, story and imagery, English (in-context and closer-wording renderings), traditional commentary with practitioner excerpts, and sources with review status. | No |
| 04 AI reflection | `#/reflect/N` | Six topics (existing values `general`, `relationship`, `career`, `study`, `wealth`, `health`), optional situation and current-feeling chips, depth (concise / more culture → existing `visitorType` local / tourist), optional 500-character question with counter and clear button. A consent checkbox plus the submit button is the only way to call `/api/interpret`. | Only on confirmed submit |
| 05 Result | `#/result/N` | AI summary, cultural story and context, 2–3 reflection questions, sources, evidence-limit notice, AI-generated label with model and time. The Agentic RAG log is collapsed by default. | No |
| Card | `#/card/N` | Free digital poem card drawn on a Canvas from local artwork in ink-wash, woodcut or vintage-slip style; PNG download. Never includes the question or AI result. | No |

Privacy and cost behaviour:

- Loading pages, switching pages, choosing a lot or switching language never calls OpenAI. Switching language keeps an existing AI result and labels the language it was generated in.
- The question, options and results live only in page memory (no localStorage/sessionStorage). Reloading drops them.
- Identical requests in the same tab reuse the existing result; the submit button is locked while a request is in flight and for five seconds after.
- `/api/health` (read-only) reports whether the model is configured and whether the shared budget is exhausted; if either blocks AI, submit is disabled and the database reading is offered.
- An evidence-limited response is a fixed server notice (`contentOrigin: fixed_evidence_limit_notice`), labelled differently from live model output (`ai_generated`).

### Agentic RAG behind `/api/interpret`

1. **Select a poem** from the Lungshan Temple Guanyin 100 system.
2. **Add context privately** (optional). The question, and optional allowlisted situation/feeling codes (for example `career` → `job_change`; `anxious`), are used only during the request and are never written to the database or echoed in the response.
3. **Retrieve grounded evidence.** The server filters by temple, poem system, and poem number, then ranks the poem's knowledge-base passages and any matching, provenance-labelled practitioner excerpts.
4. **Evaluate the evidence.** An LLM checks whether the retrieved passages support the requested cultural reading and identifies missing evidence.
5. **Rewrite once when needed.** If evidence is insufficient, the agent rewrites the search query and performs one additional retrieval/evaluation round. The server enforces a maximum of two retrieval rounds.
6. **Generate a bilingual reading.** The LLM must stay within the retrieved Chinese anchor text, translation notes, allusion evidence, and uncertainty boundaries. The response includes sources and two or three reflection questions.

If the evidence remains insufficient, the system returns a bilingual uncertainty message instead of inventing an allusion or pretending to quote a practitioner.

## Architecture

```text
Browser (Chinese / English UI)
        |
        |  /api/interpret or /api/card
        v
Cloudflare Worker
  └─ LangGraph.js Agentic RAG
       PLAN → RETRIEVE → EVALUATE
                    ├─ sufficient → GENERATE
                    └─ missing → REWRITE → RETRIEVE → EVALUATE
                                           └─ still missing → UNCERTAIN
        |
        ├─ D1: poems, grounded translations, source checks, practitioner evidence, budget
        └─ OpenAI API: chat completions and embeddings
           (image generation route kept in code, disabled unless CARD_ART_ENABLED=true)
```

The production workflow is implemented in [`worker/agentic-rag.js`](worker/agentic-rag.js). The public corpus is seeded from [`data/lungshan-poems.json`](data/lungshan-poems.json); schema migrations live in [`drizzle/`](drizzle/). The browser calls the Worker rather than exposing an OpenAI key in frontend code.

## Retrieval and evidence policy

- Knowledge base: all 100 poems in the Bangka Lungshan Temple Guanyin 100 system.
- Retrieval: selected-lot isolation, semantic ranking, and a small top-three evidence set.
- Practitioner knowledge: only excerpts with explicit provenance and coverage are eligible; an authored editorial note cannot satisfy a request for an interview or verbatim practitioner quotation.
- Translation: English is generated from the verified Traditional Chinese anchor, plain-language notes, allusion notes, and a locked glossary. It is an AI-assisted interpretation, not an official temple English version.
- Uncertainty: unresolved historical names, text variants, and source conflicts are shown to the visitor instead of silently corrected.
- Safety: the UI frames poems as cultural reflection and avoids medical, legal, investment, pregnancy, or other high-stakes predictions.

See [`docs/agentic-rag.md`](docs/agentic-rag.md), [`docs/knowledge-base.md`](docs/knowledge-base.md), [`docs/grounded-english.md`](docs/grounded-english.md), and [`docs/practitioner-evidence.md`](docs/practitioner-evidence.md) for the detailed design and provenance limits.

## Technology

- **Frontend:** semantic HTML, CSS, and browser JavaScript (`frontend/`)
- **Backend:** Cloudflare Worker-style server (`worker/`)
- **Agent orchestration:** LangGraph.js (`@langchain/langgraph`)
- **LLM and retrieval:** OpenAI chat completions plus `text-embedding-3-small`
- **Poem card:** browser Canvas composition from `artwork/` (no API). The old paid `/api/card-art` handler is retained but returns `410 CARD_ART_DISABLED` unless `CARD_ART_ENABLED=true`.
- **Database:** Cloudflare D1 with SQL migrations (`drizzle/`)
- **Build:** esbuild and Node.js scripts (`scripts/`)
- **Tests:** Node's test runner and RAG/evidence integration checks (`tests/`)

## Budget guardrail

The public deployment keeps the existing shared application allocation of **US$9.20** (`920` cents). Before an AI request, D1 atomically reserves:

- `3` cents for one interpretation request, including up to two retrieval/evaluation rounds, one rewrite, and one final generation;
- `8` cents for one image card (only if the disabled `/api/card-art` route is deliberately re-enabled).

Failed attempts remain counted. This is a conservative application allocation, not a live OpenAI billing meter. The limit is enforced server-side and cannot be raised by a browser parameter.

### Request-frequency guard

`/api/interpret`, `/api/grounded-translation` and (if enabled) `/api/card-art` add two free checks before any budget reservation:

- an identical request from the same client while the first is still running returns `409 DUPLICATE_REQUEST`;
- each client may send one request every 4 seconds and at most 8 per 10 minutes; otherwise `429 RATE_LIMITED` with `Retry-After`.

Clients are identified by a SHA-256 hash of Cloudflare's `cf-connecting-ip`, kept only in the Worker isolate's memory. This is best effort: each isolate keeps its own counters, which reset when the isolate is recycled. The D1 budget cap remains the hard limit. Requests without `cf-connecting-ip` (local preview, tests) skip this guard.

## Deployment

1. Apply the existing D1 migrations in `drizzle/`. This redesign adds no migration; tables and columns are unchanged.
2. Keep `OPENAI_API_KEY` as a deployment secret (see `docs/openai-setup.md`). The existing key and `ai_budget` row are reused; nothing is reset.
3. Optional: `CARD_ART_ENABLED=true` re-enables the paid image route. Leave it unset for the public site.
4. Run `npm run build` and deploy `dist/` as before (`.openai/hosting.json` is unchanged).

## Local development

```bash
npm install
npm run build
npm run validate
node --test tests/rag.test.mjs
node scripts/check-editorial.mjs
npm run dev
```

`npm run dev` runs without D1 or a key, so it shows the database reading and the "AI not configured" state. On Node 22, pass the test file rather than the `tests/` directory.

## Known limitations

- The rate limit is per Worker isolate, not global. A global limit would need Cloudflare's Rate Limiting binding or a D1 table, which this version does not add.
- Clickable explanations exist only where sourced data exists: every verse line and title, 10 lots with title figures, 6 with separately cited stories, and 3 with dictionary lexical notes (lexical notes and English line rationales need the D1 translation table).
- Fonts load from Google Fonts. If blocked, system fonts are used, including on the Canvas card.
- English and modern readings remain AI-assisted editorial drafts awaiting human bilingual and practitioner review.
- See `docs/contextual-interpretation-proposal.md` for proposed (not implemented) data changes for situation-aware interpretation and better English.

The Worker reads `OPENAI_API_KEY` only from the deployment environment. Copy `.env.example` if one is provided for local tooling, but never commit a real key. See [`docs/openai-setup.md`](docs/openai-setup.md) for deployment configuration and key-safety guidance.

## Project layout

```text
frontend/   staged bilingual SPA: landing, selection, cultural reading, AI reflection, result, Canvas card
worker/     API routes, Agentic RAG graph, grounded translation and D1 access
data/       100-poem corpus, source audits, translations and practitioner evidence
drizzle/    D1 schema migrations
docs/       architecture, provenance, translation and setup notes
tests/      RAG, privacy, budget, rate-limit, card-gating and evidence-boundary tests
scripts/    build, validation and corpus utilities
artwork/    public decorative artwork used by the interface
```

## Responsible use

The app supports learning about Taiwanese temple culture and private reflection. It does not speak for Guanyin, replace temple staff, or provide certainty about the future. For health, legal, financial, relationship-safety, or other consequential decisions, consult an appropriate qualified professional and make the decision yourself.

## License and source note

The repository contains a student project prototype and a structured cultural knowledge base. Original Chinese poems and historical references are treated as historical source material; modern summaries and English readings are clearly labelled as editorial/AI-assisted. Check the cited source links and the notes in `data/` before reusing the corpus for another temple or fortune-poem system.

