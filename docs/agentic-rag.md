# Agentic RAG workflow

The production Worker uses LangGraph.js, following the teaching document's State, Node, Conditional Edge and Loop structure.

PLAN initializes the query from the selected topic and optional question using fixed logic. RETRIEVE hard-filters to the selected temple, system and lot, then semantically ranks its eight corpus chunks plus any verified matching practitioner excerpts read from D1, and selects three. EVALUATE uses the LLM to judge whether the accumulated passages support the requested cultural reading. Relevant passage IDs are validated against the retrieved set. Practitioner requests also require matching practitioner evidence; authored excerpts cannot satisfy interview/transcript requests. See practitioner-evidence.md for provenance and coverage.

Sufficient evidence routes to GENERATE. Otherwise the first evaluation routes to an LLM REWRITE and a second RETRIEVE/EVALUATE. If evidence is still insufficient, UNCERTAIN returns a fixed bilingual explanation. The two-round limit is enforced by the server graph and cannot be raised by a client argument. Malformed evaluator or rewrite responses stop the request; they never silently bypass evaluation.

The graph returns a trace with node names, round counts, selected passage IDs and similarity scores, missing-evidence categories and verdicts. It omits visitor questions and rewritten queries. The site shows a concise bilingual account under “How sources were checked”. No graph checkpointer or external tracing is configured. Private query state exists only during the request. Only public corpus vectors are cached.

The existing D1 ai_budget table remains the shared, atomic counter capped at 920 cents. Each reading reserves 3 cents before any embeddings or LLM calls, covering up to two evaluations (350 output tokens each), one rewrite (180 tokens), one final generation (1,500 tokens), and at most three embedding HTTP requests. Every upstream request body is limited to 30,000 UTF-8 bytes. Images still reserve 8 cents. Failed attempts remain counted. This is a conservative application allocation rather than a live OpenAI billing meter. Existing spending is retained across deployments.

Tests exercise early success, successful query rewriting, evidence still missing after two rounds, invalid evaluator IDs, selected-lot isolation, private-data exclusion, shared spending and concurrent admission at the cap. The production smoke test uses a normal cultural question and a request for an unavailable exact practitioner quotation to inspect the actual LLM routes.
