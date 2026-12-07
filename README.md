# 籤詩白話解讀 · Fortune Poem Interpreter (`redesign`)

**艋舺龍山寺觀音一百籤的隱私優先、中英雙語文化導覽與反思工具。**  
**A private, bilingual cultural guide and reflection tool for Bangka Lungshan Temple's Guanyin 100 Fortune Poems.**

- **Redesign Live Site（改版公開網站）：** https://fortune-poem-interpreter-redesign.fortune-poem-interpreter.workers.dev
- **Branches（分支說明）：**
  - `main`：保留原始版本與原部署專案（Preserves the original version and original OpenAI Site）。
  - `redesign`：本改版與介面精修版本，部署於獨立的 Cloudflare Workers + D1（This redesigned & refined version, deployed independently on Cloudflare Workers + D1）。

> **聲明 / Notice：** 本專案為文化學習與自我反思工具，不是算命預測服務，也不是廟方官方英譯。最終解讀與人生決定皆由使用者自行判斷。  
> This project is a cultural-learning and reflection tool, not a divination service or an official temple translation. The visitor makes the final interpretation and decision.

---

## 改版重點：與原版（`main`）的比較 · What Improved vs. Original (`main`)

| 面向 / Area | 原版（`main`） / Original | 改版（`redesign`） / Redesign |
|---|---|---|
| **介面架構 / UI Flow** | 單頁長版表單，資訊一次全部展開。<br>Single long scrolling page with all sections shown at once. | **分階段單頁應用（Hash Routing）**：極簡首頁四入口 → 線上求籤小遊戲 / 文化探索 / 關於我們 / 選籤 → 讀籤 → AI 反思 → 解讀結果 → 免費籤詩卡，支援瀏覽器返回鍵並保留所選籤號。<br>**Staged SPA with hash routes** (`#/`, `#/draw`, `#/culture`, `#/about`, `#/select`, `#/poem/N`, `#/reflect/N`, `#/result/N`, `#/card/N`) supporting browser Back and keeping the chosen lot. |
| **首頁與互動體驗 / Entry & Culture UX** | 直接進入選籤與解讀。<br>Direct entry into selection/reading. | 極簡 2×2 四入口首頁：**「線上求籤小遊戲」**（默念→擲筊→搖籤後自動跳轉解籤頁）、**「已有籤詩」**、**「關於籤詩文化」**（附**龍山寺求籤六步驟視覺圖解**、**試擲筊杯體驗**與**中英籤詩知識小遊戲**）以及**「關於我們」**。<br>Minimalist 2×2 landing with **Online Drawing Game** (auto-opens the drawn poem), **I already have a poem**, **Culture** (6-step Lungshan Temple infographic, interactive moon-block demo & bilingual poem quiz), and **About us**. |
| **讀籤體驗 / Reading UX** | 靜態顯示原文與註解。<br>Static verse and commentary display. | **互動式逐句展開**（點選任一句即展開白話與英文依據，附展開箭頭指示）、**可點擊籤題／人物／詞義晶片**，以及 **6 個分類分頁**（白話含義、逐句解釋、典故意象、英文轉譯、傳統籤解、來源審核）。<br>**Interactive verse lines** (click any line to expand plain-language notes), **clickable title/figure/lexical chips**, and **6 WAI-ARIA tabs** with mobile scroll indicators. |
| **AI 反思情境 / Reflection Context** | 僅選擇主題與輸入自由文字。<br>Topic + free-text question only. | 新增**具體情境晶片**（如工作→求職／轉職／升遷／壓力）與**此刻心情晶片**（白名單代碼，不存資料庫）、明確的**隱私同意勾選**與一鍵清除；並校準 RAG 評估與生成提示，讓回答**緊扣提問本身與情境輕重**（日常小選擇不再套用「面臨困難」模板）。<br>Adds **allowlisted situation & feeling chips** (never stored), explicit **privacy consent**, and calibrated RAG prompts that **focus directly on the visitor's actual question and scale**. |
| **數位籤詩卡 / Poem Card** | 呼叫付費 OpenAI 圖片生成（每次預留 US\$0.08）。<br>Paid OpenAI image generation (US\$0.08 reserved per card). | 改為**瀏覽器 Canvas 免費即時合成**（水墨、木刻、復古籤紙三款風格），零 API 費用、支援中英雙語底註與中文避孤字排版，並**可選擇性納入本次 AI 反思摘要**打造個人化籤詩卡（絕不含原始提問）；舊 `/api/card-art` 預設停用（回傳 `410`）。<br>**Free browser Canvas composition** (Ink wash, Woodcut, Vintage slip) with zero API cost, bilingual footers, CJK widow prevention, and an **opt-in personalized AI reflection summary** (never includes the raw question); paid `/api/card-art` disabled by default (`410`). |
| **防呆與成本保護 / Cost & Rate Guards** | 依賴 D1 總預算上限。<br>Relied on D1 global budget cap. | 閱讀籤詩、換頁、切換語言**完全不呼叫 AI**；新增**同分頁重複請求快取**、送出後 5 秒冷卻，以及伺服器端**每使用者並發鎖（`409`）與頻率限制（`429`）**。<br>**Zero automatic AI calls** on browsing or language switches; adds **in-tab result reuse**, 5-second cooldown, and server-side **per-client duplicate (`409`) & rate-limit (`429`) guards**. |
| **雙語與響應式 / Bilingual & A11y** | 基本中英切換與響應式排版。<br>Basic bilingual toggle & layout. | **完整中英優先體驗**（切換 EN 後，頁首、選籤預覽、逐句說明、典故分頁、選項晶片與數位籤卡皆以英文為主）；精修桌面／平板（`920px` 斷點）／手機（`390px`）排版、搜尋零結果空狀態與 `inert` 隱藏分頁隔離。<br>**Full English-first EN mode** across header, selection preview, line-by-line notes, chips, and poem cards; refined responsive layout (`920px` breakpoint), search empty-state, and `inert` stage isolation. |
| **獨立公開部署 / Hosting** | 綁定原 OpenAI Site。<br>Bound to original OpenAI Site. | 新增 `wrangler.toml` 部署至獨立的 **Cloudflare Workers + D1**，並讓本機 `scripts/dev.mjs` 自動載入 `.env.local` 與本機 SQLite D1 模擬層。<br>Deployed independently to **Cloudflare Workers + D1** (`wrangler.toml`), with `scripts/dev.mjs` loading `.env.local` and a local SQLite D1 shim. |

---

## 分階段使用流程 · How the Interface Works

| 頁面 / Page | 路由 / Route | 功能說明（中文） | What Happens (English) | 呼叫 OpenAI？ |
|---|---|---|---|---|
| **首頁 Landing** | `#/` | 極簡一屏設計、中英切換，提供 2×2 四入口：線上求籤小遊戲、已有籤詩、關於籤詩文化、關於我們。 | Minimalist one-screen landing with EN/中文 toggle and 4 entries: Draw online, Already have a poem, Culture, About us. | 否 / No |
| **壹 · 線上求籤 Draw** | `#/draw` | 三步驟文化模擬（默念問題 → 擲筊請示 → 搖籤抽籤），抽出籤號後自動直接跳轉至該首解籤頁。 | 3-step cultural simulation (think → toss blocks → shake tube) that opens the drawn poem page automatically. | 否 / No |
| **參 · 文化探索 Culture** | `#/culture` | 文化卡片、**龍山寺求籤六步驟視覺圖解（含聖／笑／陰筊圖示）**、**互動試擲筊杯**與**中英籤詩知識小遊戲**。 | Culture cards, **6-step Lungshan Temple ritual infographic**, **interactive moon-block demo**, and **bilingual fortune poem quiz**. | 否 / No |
| **肆 · 關於我們 About** | `#/about` | 專題理念、隱私保護說明、資料審核狀態與百首 JSON／CSV 查核連結。 | Project overview, privacy policy, source review status, and 100-poem JSON/CSV audit links. | 否 / No |
| **步驟 1 · 選籤 Selection** | `#/select` | 支援籤號／籤題／詩句搜尋（含零結果提示與 `Enter` 快選）與區間瀏覽，需按**確認**才進入。 | Search by number/title/verse (with empty-state clear & `Enter`-to-select) or browse by range; confirms before reading. | 否 / No |
| **步驟 2 · 文化解讀 Reading** | `#/poem/N` | 純資料庫閱讀：逐句點選看白話／英文依據、典故與詞義晶片，以及 6 個分頁（白話、逐句、典故、英文、傳統、來源）。 | Database-only reading: clickable verse lines, title/figure/lexical chips, and 6 tabs (Meaning, Line by line, Story & imagery, English, Traditional, Sources). | 否 / No |
| **步驟 3 · AI 反思 Reflect** | `#/reflect/N` | 6 大主題、具體情境與心情晶片、深度選擇、500 字選填問題。必須勾選同意並按送出才會呼叫 `/api/interpret`。 | 6 topics, optional situation/feeling chips, depth toggle, optional 500-char question. Requires consent checkbox + explicit submit to call `/api/interpret`. | 僅送出時 / Only on submit |
| **步驟 4 · 解讀結果 Result** | `#/result/N` | 顯示緊扣提問的白話主旨、文化典故與情境、2–3 個反思問題、引用來源與可展開的 Agentic RAG 檢索紀錄。 | Shows question-focused plain summary, cultural context, 2–3 reflection prompts, sources, and collapsible Agentic RAG log. | 否 / No |
| **數位籤詩卡 Card** | `#/card/N` | 瀏覽器 Canvas 合成三款風格 PNG 下載，可勾選納入本次 AI 反思摘要打造個人化籤詩卡（不含原始提問）。 | Free browser Canvas PNG card in 3 styles, with opt-in personal AI reflection summary (never includes raw question). | 否 / No |

---

## Agentic RAG 系統運作原理 · How the Agentic RAG System Works

當使用者在「AI 反思」頁面確認送出後，Cloudflare Worker 會透過 LangGraph.js（[`worker/agentic-rag.js`](worker/agentic-rag.js)）與 [`worker/index.js`](worker/index.js) 執行以下管線：

When a visitor confirms and submits on the AI reflection page, the Cloudflare Worker runs a LangGraph.js workflow ([`worker/agentic-rag.js`](worker/agentic-rag.js) + [`worker/index.js`](worker/index.js)):

```text
Browser (中文 / English SPA)
        │  POST /api/interpret  (lot #, topic, allowlisted situation/feeling, optional question)
        ▼
Cloudflare Worker
  ├─ 1. Request Guard (per-client 409 duplicate lock & 429 rate limit in isolate memory)
  ├─ 2. Atomic D1 Budget Check (reserves 3¢ against shared 920¢ cap before any OpenAI call)
  └─ 3. LangGraph.js Agentic RAG
        PLAN ──► RETRIEVE (hard-filtered to selected lot ONLY, top-3 semantic chunks)
                     │
                     ▼
                 EVALUATE (LLM checks if retrieved passages actually support the request)
                     ├─ sufficient ──────────────────────────► GENERATE (bounded bilingual reading)
                     └─ missing ──► REWRITE (max 1 retry) ──► RETRIEVE ──► EVALUATE
                                                                               └─ still missing ──► UNCERTAIN (fixed server notice)
        │
        ├─ Cloudflare D1: grounded_translations, practitioner_quotes, translation_references, ai_budget
        └─ OpenAI API: text-embedding-3-small (semantic ranking) + gpt-4o-mini (evaluate / rewrite / generate, store: false)
```

### 核心設計保證 · Key RAG Safeguards

1. **嚴格單籤隔離（Hard Selected-Lot Isolation）**  
   檢索前先依「廟宇 (`lungshan`) + 籤系 (`lungshan-guanyin-100`) + 籤號 (`1–100`)」硬過濾，其他 99 首籤詩絕不會進入候選集，避免張冠李戴。  
   Candidates are hard-filtered by temple, poem system, and lot number before semantic ranking so passages from other lots can never leak in.
2. **雙輪上限的自我評估（Bounded Two-Round Self-Evaluation）**  
   第一輪取得分數最高的 3 個片段後，評估節點檢查證據是否足以回答。若不足（例如缺少典故、翻譯依據或解籤者原話），會改寫查詢再檢索**最多一輪**。  
   After retrieving the top 3 chunks, the evaluator verifies evidence sufficiency. If evidence is missing, it rewrites the query for at most one additional round (max 2 rounds total).
3. **依據不足不硬答（Honest Uncertainty Fallback）**  
   兩輪後若資料仍不足（例如使用者要求某首沒有收錄的「解籤老師現場訪談逐字稿」），系統不會瞎編，而是直接回傳伺服器端固定說明（`contentOrigin: "fixed_evidence_limit_notice"`），並在畫面上與 AI 即時生成內容（`contentOrigin: "ai_generated"`）明確區隔。  
   If evidence remains insufficient after two rounds (e.g., asking for an unrecorded practitioner interview transcript), the server returns a fixed bilingual uncertainty notice (`fixed_evidence_limit_notice`), clearly distinguished from live AI output (`ai_generated`).
4. **公私分離的向量快取（Public-Only Vector Cache）**  
   僅快取公開籤詩知識庫片段的向量（並以完整內容作為 cache key，資料更新即自動失效）；使用者的問題與查詢向量只在單次請求記憶體中存活，不寫入資料庫。  
   Only public corpus chunk embeddings are cached (keyed by content so updates invalidate stale vectors); visitor questions and query embeddings remain request-local and are never persisted.

---

## 資料庫架構、英文轉譯依據與資料溯源 · Knowledge Base, English Grounding & Data Provenance

本站的知識庫由多層可追溯資料組成，並透過 D1 資料表與 JSON 稽核檔維護版本一致性：

The knowledge base combines multiple provenance-labelled layers backed by `data/` JSON files and Cloudflare D1 tables:

| 資料層 / Data Layer | 檔案與資料表 / Files & D1 Tables | 內容與角色（中文） | Contents & Role (English) |
|---|---|---|---|
| **觀音一百籤主語料** | [`data/lungshan-poems.json`](data/lungshan-poems.json) | 收錄龍山寺觀音靈籤第 1–100 首原始籤文、籤題、傳統等級、逐句白話、典故摘要與來源連結。其中第 1–10、16、35、37、46、47 首已核對龍山寺官方季刊圖版。 | All 100 Bangka Lungshan Guanyin lots (original verse, titles, grades, line notes, allusion summaries, source URLs). Lots 1–10, 16, 35, 37, 46, and 47 are checked against official temple journal facsimiles. |
| **中文錨點英文修訂稿** | [`data/editorial-english-revisions.json`](data/editorial-english-revisions.json)<br>`grounded_translations` (D1) | 全部 100 首皆以**中文原文與註解的 SHA-256 雜湊值**作為版本錨點，搭配鎖定詞彙表（`translation-glossary.json`）與詞義查核（`translation-lexicon.json`）產生英文語境轉譯與逐句依據。若中文錨點變動，舊譯自動失效。 | All 100 lots carry immutable English revisions anchored to a **SHA-256 hash of the Chinese source**, using a locked glossary and dictionary sense checks. If the Chinese anchor changes, stale English drafts are excluded automatically. |
| **暫譯與原件查核紀錄** | [`data/targeted-source-checks.json`](data/targeted-source-checks.json)<br>[`data/source-followup-eight.json`](data/source-followup-eight.json) | 記錄未解古字、異文與典故分歧（如第 24、37、57、58、63、78、79、80、85、87、95 首標為 `provisional` 暫譯），查核限制會一併顯示於介面並帶入 RAG 提示詞中。 | Records unresolved classical phrasing, text variants, and source conflicts (`provisional` flags on unresolved lots). These limits are displayed in the UI and carried into RAG generation. |
| **解籤者原話摘錄** | [`data/practitioner-quotes.json`](data/practitioner-quotes.json)<br>`practitioner_quotes` (D1) | 收錄經原頁核對的公開著作短引述（附作者、身分來源、紙本頁碼與 PDF 頁碼）；明確標示為「公開著作原文摘錄，非訪談逐字稿」，AI 不可偽造未收錄籤號的專家引述。 | Source-checked short excerpts from published practitioner writing (with author role source, printed page, and PDF page), explicitly labelled as published excerpts rather than interview transcripts. |
| **外部英譯參考與百首核對** | [`data/translation-references.json`](data/translation-references.json)<br>[`data/english-translation-audit.json`](data/english-translation-audit.json)<br>`translation_references` (D1) | 收錄 102 則經四句比對相符的外部短摘錄（知籤意 100/100、吉祥寶聚寺第 93 首、Shih 2011 第 14 首學術註解）；同號異文版本一律隔離排除，不進入本籤 RAG。 | 102 aligned external short excerpts (Pdways 100/100, BW Monastery lot 93, Shih 2011 lot 14). Same-number editions with mismatched verses are quarantined and excluded from RAG. |

> **英文轉譯審核狀態 / English Review Status：** 所有 100 首英文轉譯皆已通過 AI 編輯修訂、詞彙鎖定與自動化依據檢查，但**全部仍標示為 `human_review: pending`（待真人雙語與解籤文化覆核）**，並非龍山寺官方英文定譯。  
> All 100 English renderings have passed AI editorial revision, locked glossary checks, and automated grounding audits, and remain marked **`human_review: pending`** — they are Chinese-grounded cultural drafts, not official temple translations.

詳細設計文件請見 / Detailed technical docs: [`docs/agentic-rag.md`](docs/agentic-rag.md) · [`docs/knowledge-base.md`](docs/knowledge-base.md) · [`docs/grounded-english.md`](docs/grounded-english.md) · [`docs/practitioner-evidence.md`](docs/practitioner-evidence.md) · [`docs/contextual-interpretation-proposal.md`](docs/contextual-interpretation-proposal.md)

---

## 隱私、預算與頻率保護 · Privacy, Budget & Rate Guardrails

- **隱私（Privacy）：** 個人問題、情境與心情選項、AI 解讀結果只存在瀏覽器當前分頁的記憶體中（不使用 `localStorage` / `sessionStorage`，不寫入 D1），關閉或重新整理即消失；OpenAI API 呼叫皆設定 `store: false`。  
  Questions, context chips, and AI results live only in page memory (no browser storage, no DB writes) and vanish on reload. All OpenAI chat requests set `store: false`.
- **預算上限（Shared Budget Cap）：** 伺服器端透過 D1 `ai_budget` 單筆原子寫入強制控管 **US\$9.20（920 cents）** 的總額度，每次 `/api/interpret` 預留 `3` cents（最多約 **306 次** AI 反思；含最多兩輪檢索、評估、改寫與生成），失敗嘗試亦計入，無法由前端繞過。  
  Server-side D1 atomically enforces a shared **US\$9.20 (`920` cents)** cap, reserving `3` cents per `/api/interpret` request (up to **306 readings**) before any OpenAI call.
- **單次提問 Token 用量與實際成本（Per-Request Tokens & Real Cost）：**
  - 瀏覽 100 首籤詩、逐句註解、切換中英與製作免費數位籤詩卡皆為 **0 token / \$0**。
  - 單次 AI 反思使用 `gpt-4o-mini`（`evaluate_evidence` 上限 350 output tokens、`rewrite_query` 上限 180 output tokens、`fortune_reading` 上限 1,500 output tokens）與 `text-embedding-3-small`（公開片段向量依籤快取）：
    - **一般 1 輪完成：** 約 **3,500–5,500 tokens**，OpenAI 實際計費約 **US\$0.0008–US\$0.0015**（約 0.1 美分）。
    - **觸發第 2 輪查詢改寫：** 約 **5,500–8,000 tokens**，OpenAI 實際計費約 **US\$0.0015–US\$0.0025**（約 0.2 美分）。
    - 應用程式的 US\$0.03 D1 預留額度為保守安全緩衝（約為實際 API 費用的 15 倍），即使 306 次額度全數用完，OpenAI 實際帳單通常仍低於 US\$0.50。  
  - Browsing all 100 poems, interactive notes, language switching, and free Canvas cards use **0 tokens / \$0**. A typical 1-round `/api/interpret` call uses **~3,500–5,500 tokens** (~**US\$0.0008–\$0.0015** real OpenAI cost); a 2-round call with 1 rewrite uses **~5,500–8,000 tokens** (~**US\$0.0015–\$0.0025**). The US\$0.03 D1 reservation is a conservative ~15× buffer, so even all 306 reserved readings typically cost under US\$0.50 on OpenAI.
- **頻率與防重複（Rate & Duplicate Guard）：** 以 `cf-connecting-ip` 的 SHA-256 雜湊值於 Worker 記憶體內實作（不寫入 D1）：同請求並發回傳 `409 DUPLICATE_REQUEST`，每 4 秒最多 1 次、每 10 分鐘最多 8 次，超限回傳 `429 RATE_LIMITED`。  
  In-memory per-isolate guard keyed by SHA-256 of `cf-connecting-ip`: concurrent identical requests return `409 DUPLICATE_REQUEST`; clients are limited to 1 request per 4 s and 8 per 10 min (`429 RATE_LIMITED`).

---

## 本機開發與部署 · Local Development & Deployment

### 本機開發 / Local Development

```bash
npm install
npm run build
npm run validate
node --test tests/rag.test.mjs
node scripts/check-editorial.mjs
npm run dev
```

- `npm run dev` 會啟動 `http://localhost:3000`。若本機有 `.env.local`（包含 `OPENAI_API_KEY=...`，已被 `.gitignore` 排除），[`scripts/dev.mjs`](scripts/dev.mjs) 會自動載入該金鑰並啟動內建 SQLite D1 模擬資料庫，讓 AI 反思、解籤者原話與英文參考皆可在本機完整測試。  
  `npm run dev` serves `http://localhost:3000`. If `.env.local` defines `OPENAI_API_KEY` (gitignored), [`scripts/dev.mjs`](scripts/dev.mjs) loads it and attaches an in-memory SQLite D1 shim with all `drizzle/` migrations so AI reflection, practitioner quotes, and translation references work locally.

### Cloudflare Workers + D1 部署 / Deploying on Cloudflare Workers + D1

本 `redesign` 分支包含獨立的 [`wrangler.toml`](wrangler.toml) 設定（不影響 `main` 分支的原站）：

```bash
npx wrangler login
npx wrangler d1 migrations apply fortune-poem-interpreter-redesign --remote -y
npx wrangler secret put OPENAI_API_KEY
npx wrangler deploy
```

> 金鑰僅透過 `wrangler secret put`（或託管平台 Secret）設定，切勿寫入程式碼或提交至 Git。詳見 [`docs/openai-setup.md`](docs/openai-setup.md)。  
> Never commit `OPENAI_API_KEY` to Git; configure it only as a host secret. See [`docs/openai-setup.md`](docs/openai-setup.md).

---

## 專案目錄 · Project Layout

```text
frontend/   分階段雙語 SPA（首頁、文化探索、選籤、讀籤、AI 反思、結果、Canvas 籤詩卡）
worker/     Cloudflare Worker API 路由、LangGraph.js Agentic RAG、英文錨點轉譯與 D1 存取
data/       100 首籤詩語料、來源查核、英文修訂稿、詞義辨析與解籤者引述
drizzle/    D1 SQL 資料庫遷移（0000–0003）
docs/       架構、資料溯源、英文轉譯與部署設定說明
tests/      22 項 RAG、隱私、預算、頻率限制與證據邊界自動化測試
scripts/    建置、驗證、本機開發伺服器與語料工具
artwork/    介面與免費籤詩卡使用的本地插畫資源
```
