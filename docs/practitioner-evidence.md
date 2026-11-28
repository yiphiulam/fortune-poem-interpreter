# Practitioner quotation database

The deployed D1 database stores verified short Chinese excerpts in `practitioner_quotes`. These are real database rows, not model-generated testimonials or browser storage. Schema is in `drizzle/0001_practitioner_quotes.sql`; the two reviewed seed records are in `data/practitioner-quotes.json`. The server synchronizes only these fixed reviewed records using INSERT OR IGNORE outside migrations. Existing withdrawn/pending records are not overwritten. There is no public arbitrary-write API.

Initial coverage: lots 29 and 44, one excerpt each from named author 連健亨. Both are **published authored excerpts**, not team interviews, speech transcripts, practitioner consensus, independent expert review, or temple endorsement of this app. His interpreter role is documented in the official October 2019 issue 46, printed p.10, PDF page 7. Use the date-qualified role; do not infer current employment.

## Source verification on 2026-11-29

Downloaded the official publisher PDFs, rendered and visually inspected the relevant full spreads. Checked the author bylines, exact quote characters, context, printed pages, corresponding poem slips and publication months. PDF page numbers differ from printed pages because each PDF page contains a spread.

| Lot | Authored article | Publication | Printed quote page | PDF page |
| --- | --- | --- | --- | --- |
| 29 | 百里奚食牛入相, 連健亨 | Issue 51, 2021-01 | 7 | 5 |
| 44 | 周郎赤壁敗曹兵, 連健亨 | Issue 66, 2024-12 | 7 | 5 |

Publisher URLs, source-file SHA-256 hashes, role-source links and verification dates are stored per row. Only brief excerpts are reproduced, with attribution and links; full modern articles and illustrations are not redistributed. English renditions and app context notes are separate editorial drafts awaiting bilingual review. The stored Chinese quote is unchanged apart from removing PDF line wrapping.

## Retrieval and display

`GET /api/practitioner-quotes?poemNumber=29` reads D1 and returns the matching verified rows plus database-derived coverage counts. The bilingual page renders exact quotes, source kind, author/role, dates, page references and source links using textContent. Lots without records explicitly show that no verified practitioner quote has been collected. Read errors are shown as errors, never silently presented as zero evidence.

For AI readings, the server loads approved rows filtered by the selected temple, system and lot, adds them to the semantic candidate set, then runs the existing maximum-two-round retrieval/evaluation/rewrite graph. Only evaluator-selected retrieved passages enter final generation. Cache keys incorporate public document contents, so changed/withdrawn rows cannot reuse stale document vectors. No visitor questions are inserted into this database or cache.

The evaluator receives source kinds. A deterministic check also prevents practitioner requests from succeeding without a selected matching practitioner passage, and interview/transcript requests cannot be satisfied by an authored article. Returned `practitionerQuotes` means retrieved evidence, not proof the LLM quoted or used every excerpt. The page's source panel is the authoritative exact wording.

The 920-cent shared reservation cap and existing counter are preserved. Readings still reserve 3 cents, cards 8 cents. Viewing quotation records makes no OpenAI calls.

## Adding future evidence

Verify original wording, identity, selected poem, context and source permission before adding a row. Do not relabel a reporter's paraphrase as the speaker's words. An article credited to 編輯部 must not be attributed to a practitioner. For a team interview, obtain permission for publishing the quotation and keep a verifiable transcript/source reference; label it `team_interview` only after that evidence exists. Pending/withdrawn rows stay out of public retrieval. Never invent interview dates or fill gaps with generated quotations.
