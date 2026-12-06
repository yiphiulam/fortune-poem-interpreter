# Fortune Poem Interpreter

**A private, bilingual guide to Bangka Lungshan Temple's Guanyin 100 Fortune Poems.**

Fortune Poem Interpreter helps a visitor understand a temple poem without queueing at an interpretation desk or sharing a private question with a stranger. The visitor selects a verified poem, optionally writes a question, and receives a Chinese or English cultural reading with the source passages used, an allusion explanation, and reflection prompts. Visitors can also create a collectible digital poem card.

> This project is a cultural-learning and reflection tool, not a divination service or an official temple translation. The visitor makes the final interpretation and decision.

## How it works

1. **Select a poem** from the Lungshan Temple Guanyin 100 system.
2. **Add context privately** (optional). The question is used only during the request and is not written to the application's database.
3. **Retrieve grounded evidence.** The server filters by temple, poem system, and poem number, then ranks the poem's knowledge-base passages and any matching, provenance-labelled practitioner excerpts.
4. **Evaluate the evidence.** An LLM checks whether the retrieved passages support the requested cultural reading and identifies missing evidence.
5. **Rewrite once when needed.** If evidence is insufficient, the agent rewrites the search query and performs one additional retrieval/evaluation round. The server enforces a maximum of two retrieval rounds.
6. **Generate a bilingual reading.** The LLM must stay within the retrieved Chinese anchor text, translation notes, allusion evidence, and uncertainty boundaries. The response includes sources and two or three reflection questions.
7. **Create a poem card.** The card uses public poem and cultural content only; it does not include the visitor's private question.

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
        └─ OpenAI API: chat completions, embeddings, and image generation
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
- **Personalized card:** OpenAI image generation, with a fixed budget reservation
- **Database:** Cloudflare D1 with SQL migrations (`drizzle/`)
- **Build:** esbuild and Node.js scripts (`scripts/`)
- **Tests:** Node's test runner and RAG/evidence integration checks (`tests/`)

## Budget guardrail

The public deployment keeps the existing shared application allocation of **US$9.20** (`920` cents). Before an AI request, D1 atomically reserves:

- `3` cents for one interpretation request, including up to two retrieval/evaluation rounds, one rewrite, and one final generation;
- `8` cents for one personalized image card.

Failed attempts remain counted. This is a conservative application allocation, not a live OpenAI billing meter. The limit is enforced server-side and cannot be raised by a browser parameter.

## Local development

```bash
npm install
npm run build
npm run validate
npm run dev
```

The Worker reads `OPENAI_API_KEY` only from the deployment environment. Copy `.env.example` if one is provided for local tooling, but never commit a real key. See [`docs/openai-setup.md`](docs/openai-setup.md) for deployment configuration and key-safety guidance.

## Project layout

```text
frontend/   bilingual interface, poem selection, reading and card UI
worker/     API routes, Agentic RAG graph, grounded translation and D1 access
data/       100-poem corpus, source audits, translations and practitioner evidence
drizzle/    D1 schema migrations
docs/       architecture, provenance, translation and setup notes
tests/      RAG, privacy, budget and evidence-boundary tests
scripts/    build, validation and corpus utilities
artwork/    public decorative artwork used by the interface
```

## Responsible use

The app supports learning about Taiwanese temple culture and private reflection. It does not speak for Guanyin, replace temple staff, or provide certainty about the future. For health, legal, financial, relationship-safety, or other consequential decisions, consult an appropriate qualified professional and make the decision yourself.

## License and source note

The repository contains a student project prototype and a structured cultural knowledge base. Original Chinese poems and historical references are treated as historical source material; modern summaries and English readings are clearly labelled as editorial/AI-assisted. Check the cited source links and the notes in `data/` before reusing the corpus for another temple or fortune-poem system.

