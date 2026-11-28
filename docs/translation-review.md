# Context-informed bilingual reading

Revision dated 2026-11-22 responds to the teacher's feedback about unnatural literal translations and missing practitioner knowledge.

All 100 English verse renderings were revised as AI-assisted editorial drafts using the full verse, the stored Chinese line meanings, the cited traditional commentary and existing allusion notes. These drafts have not received a bilingual expert or temple practitioner sign-off. Chinese originals, variant notes and source evidence tiers are preserved. Earlier close-reading English remains available for comparison.

The interface places natural English beside the Chinese poem, follows it with a whole-poem explanation of its imagery, and offers closer wording in a disclosure. The downloadable PNG uses the new English with wrapping. Image generation receives the poem's meaning and cultural context as well as the verse.

RAG hard-filters by the selected lot, then ranks eight candidate chunks and retrieves the top three per round. The verse chunks include Chinese line explanations and contextual English. The Agentic RAG upgrade evaluates the retrieved evidence, rewrites the query when needed, and permits at most two rounds. The final generation receives relevant evaluated passages with the original verse, English rendering and evidence status. If evidence is still insufficient, a fixed bilingual response explains that limitation instead of generating an unsupported interpretation. Responses must preserve cautionary meanings, offer constructive reflection, and avoid invented practitioner testimony.

## Lot 3 worked example

The official facsimile in Lungshan Temple journal issue 25, printed page 07, reads:

衝風冒雨去還歸  
役役勞身似燕兒  
啣得泥來成疊後  
到頭疊壞復成泥

The new rendering reads:

Through wind and rain, you hurry out and back again.  
Like a swallow building its nest, you tire yourself with ceaseless work.  
Bit by bit, the mud you carry becomes a home.  
Yet the nest gives way, and all is mud once more.

The image is repeated labor without a stable result. The related reflection concerns methods, foundations, conditions and timely adjustment. The journal's title concerns a commander of the ancient state of Yan, while 燕兒 in the poem is a swallow. These are distinct references.

Source: https://www.lungshan.org.tw/lungshan/eBooks/025.pdf#page=9

## Practitioner knowledge still to collect

Interview a consenting temple interpreter using the same source poem and two contrasting fictional situations. Ask which images and allusions guide the reading, what changes between situations, and where their interpretation has limits. Record their role, date, exact source lot, consent for publication and attribution, and their own wording separately from editorial paraphrase.

A bilingual reviewer should compare the Chinese original, interpretive English, metaphor explanation and source notes, checking whether certainty, agency, difficult images or historical details were added or lost. Publish approved interview material with its provenance only after the practitioner confirms the wording. Existing published commentary supplies sourced cultural knowledge; it is not a substitute for these uncollected interviews.
