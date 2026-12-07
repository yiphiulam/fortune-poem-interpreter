# 提案：依信眾處境調整解讀，與改善英文翻譯的資料庫修正

狀態：**提案，尚未實作為 migration**。本版只先在介面與後端加入「情境細分」與「此刻心情」兩個選填、白名單代碼（不儲存、不回傳），其餘資料表待團隊收集並核對資料後再建立。

依據：團隊田野紀錄〈解籤流程〉（解籤四步驟、下下籤處理、外國信眾處理、論文卡關案例）。該紀錄目前是團隊觀察，未經廟方審核，不可直接當成廟方說法匯入。

## 1. 田野紀錄與本系統的對應

| 解籤人員的做法 | 系統對應 | 資料需求 |
|---|---|---|
| 步驟 1–2：確認求籤儀式與提問方式 | 只做文化說明，不判定使用者儀式是否「正確」 | 文化說明卡（有來源） |
| 步驟 3：釐清處境（工作＝求職／轉職／升遷） | 已加入 `situation` 白名單代碼 | `topic_situations` 對照表 |
| 步驟 4：結合處境解籤 | 生成時參考處境挑選反思角度 | 每籤 × 主題 × 處境的**有來源**解讀要點 |
| 下下籤：指出後半段轉折，讓人「心沉穩下來」 | 已在 prompt 要求：只有詩句真的有轉折、貴人等意象時才指出，不得捏造 | 每句的「轉折／支持」標記 |
| 外國信眾：簡化、靠翻譯軟體、只有文言解籤冊 | 英文分層：直譯、語境譯、給外國人的簡明說明 | 詞彙表、典故表、審核紀錄 |

**要保留的界線**：案例中解籤人員說「最終必能順利通過」，這是人對人的安慰與預測。系統不應複製這一句，只能說「詩的後半段出現貴人相助的意象，可以想想誰能協助你」。

另外注意：案例中的伍子胥過昭關是本資料庫第 25 首，傳統等級為「上中」，不是下下籤。田野紀錄把它放在「下下籤處理」底下，應是指典故看起來凶險。建議在訪談稿中標清楚這一點，避免資料混淆。

## 2. 建議新增的資料表（D1）

全部是新增表，不修改既有表，舊 API 不受影響。

```sql
-- 2.1 主題底下的處境細分（取代程式內的硬編碼清單）
CREATE TABLE topic_situations (
  topic TEXT NOT NULL,                 -- general / relationship / career / study / wealth / health
  code TEXT NOT NULL,                  -- job_search / job_change / promotion ...
  label_zh TEXT NOT NULL, label_en TEXT NOT NULL,
  PRIMARY KEY (topic, code)
);

-- 2.2 每首籤、每個主題（與處境）的解讀要點：只收有出處的內容
CREATE TABLE contextual_readings (
  id TEXT PRIMARY KEY,
  poem_number INTEGER NOT NULL CHECK (poem_number BETWEEN 1 AND 100),
  topic TEXT NOT NULL,
  situation_code TEXT,                 -- NULL 表示整個主題通用
  guidance_zh TEXT NOT NULL,           -- 例：「先處理已知的難處，再找能協助的人」
  guidance_en TEXT,
  turning_line INTEGER CHECK (turning_line BETWEEN 1 AND 4),  -- 詩中轉折所在句
  source_kind TEXT NOT NULL CHECK (source_kind IN ('temple_publication','team_interview','published_authored_excerpt','editorial')),
  source_ref TEXT NOT NULL,            -- practitioner_quotes.id、季刊頁碼或訪談編號
  review_status TEXT NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending','practitioner_reviewed','withdrawn'))
);

-- 2.3 逐句意象標記：讓「指出轉折」有資料依據，而不是由模型自己判斷
CREATE TABLE line_annotations (
  poem_number INTEGER NOT NULL, line INTEGER NOT NULL CHECK (line BETWEEN 1 AND 4),
  role TEXT NOT NULL CHECK (role IN ('difficulty','turning_point','helper','caution','blessing','image')),
  note_zh TEXT NOT NULL, note_en TEXT,
  source_ref TEXT NOT NULL, review_status TEXT NOT NULL DEFAULT 'pending',
  PRIMARY KEY (poem_number, line, role)
);
```

訪談稿本身：既有 `practitioner_quotes` 已支援 `source_kind = 'team_interview'`。取得受訪者書面同意、確認逐字稿後，可直接放入這張表，並由 `contextual_readings.source_ref` 指向它。沒有同意書前不要匯入。

「情緒紀錄」：建議**不要儲存**。心情屬於敏感資料，又不是解讀的事實依據。目前做法是當次請求帶一個白名單代碼（`calm / anxious / confused / hopeful`），只用來調整語氣，請求結束即丟棄。若研究需要統計，應另走 IRB 與知情同意流程，並只記錄去識別化的聚合數字。

## 3. 讓英文翻譯更準確的資料修正

問題不在「再翻一次」，而在外國人缺少文化背景，且英文目前只有 AI 編輯修訂、尚無真人審核。建議分四層：

```sql
-- 3.1 文化詞彙表：同一詞在 100 首中統一譯法（目前 translation-lexicon.json 只有 3 筆）
CREATE TABLE cultural_terms (
  term_zh TEXT PRIMARY KEY,            -- 菱花鏡、高人、昭關、六甲 ...
  pinyin TEXT,                         -- 人名地名用漢語拼音：Wu Zixu、Zhao Pass
  literal_en TEXT,                     -- 字面
  contextual_en TEXT NOT NULL,         -- 在籤詩中的意思
  explain_en TEXT NOT NULL,            -- 給外國人的一兩句背景
  no_equivalent INTEGER NOT NULL DEFAULT 0,  -- 英文無對應概念時保留拼音並加註
  forbidden_en TEXT,                   -- 已知誤譯，例 lotus（菱花鏡）、leaves（叶）
  source_url TEXT NOT NULL, review_status TEXT NOT NULL DEFAULT 'pending'
);
CREATE TABLE poem_terms (poem_number INTEGER NOT NULL, term_zh TEXT NOT NULL, line INTEGER, PRIMARY KEY (poem_number, term_zh));

-- 3.2 典故表：同一人物或故事常出現在多首籤，獨立成表並加簡明版
CREATE TABLE allusions (
  id TEXT PRIMARY KEY, name_zh TEXT NOT NULL, name_en TEXT NOT NULL,
  who_what_en TEXT NOT NULL,           -- 一句話：他是誰、發生什麼事
  summary_zh TEXT NOT NULL, summary_en TEXT NOT NULL,
  source_url TEXT NOT NULL, review_status TEXT NOT NULL DEFAULT 'pending'
);
CREATE TABLE poem_allusions (poem_number INTEGER NOT NULL, allusion_id TEXT NOT NULL, relation TEXT CHECK (relation IN ('title','verse','related')), PRIMARY KEY (poem_number, allusion_id));

-- 3.3 真人審核紀錄：把目前一律 pending 的狀態變成可追蹤的審核
CREATE TABLE translation_reviews (
  id TEXT PRIMARY KEY, translation_id TEXT NOT NULL,
  reviewer_role TEXT NOT NULL CHECK (reviewer_role IN ('bilingual_translator','temple_practitioner','native_english_reader')),
  field TEXT NOT NULL,                 -- verse_en / allusion_en / core_meaning_en / term
  verdict TEXT NOT NULL CHECK (verdict IN ('approved','changes_requested')),
  note TEXT, reviewed_at TEXT NOT NULL
);
```

另外在既有翻譯資料加一個欄位層級：`simple_en`（約 CEFR B1 的簡明說明），對應田野紀錄中「改以簡單、直觀的方式說明」。

### 建議的審核流程

1. 以 `cultural_terms` 與 `allusions` 先統一用詞，再重跑翻譯管線（既有 anchor hash 機制會自動讓舊版失效）。
2. 雙語譯者審核 `verse_en`；解籤老師或熟悉籤詩的人審核寓意與典故；英語母語者（可找外國旅客做理解度測試）審核 `simple_en`。
3. 理解度測試：請外國受試者讀英文後，用自己的話說出意思，再比對中文原意。對不上的地方回填 `translation_feedback`（既有表，現有分類已涵蓋 meaning / allusion / tone / terminology）。
4. 只有 `translation_reviews` 有 approved 的欄位才把介面標示從「待審」改成「已審」。
