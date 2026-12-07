# OpenAI API 設定

此 app 的瀏覽器只呼叫本站 /api/interpret；真正的 OpenAI 請求在伺服器 Worker 執行。金鑰不放在網頁或資料庫文件。

1. 登入 https://platform.openai.com/ ，選擇或建立本專案使用的 Project。
2. 在 API 帳戶的 Billing 設定付款方式或確認可用 API 額度。ChatGPT 訂閱和 API 計費是分開的。
3. 開啟 https://platform.openai.com/api-keys ，建立新的 secret key，命名如 fortune-poem-interpreter。完整金鑰只在建立時顯示。使用 Restricted 權限時，須允許本程式的 embeddings 與 chat completions 請求及所選模型。
4. 在部署端的環境變數設定中加入下表。OPENAI_API_KEY 必須標示為 secret，值是剛建立的金鑰。不要貼入聊天、前端表單或 Git。
5. 儲存後重新部署目前版本。Sites 的環境變數變更需要重新部署才套用；只在 Windows 執行 setx 不會更新已上線的 Site。
6. 重新開啟 app，選擇第 1 首，先不填個人問題，按解讀。應能看到來源、白話說明和 2–3 個反思問題。/api/health 只回報是否已設定，不會顯示金鑰；configured 不等於已驗證額度或模型權限。

| 變數 | 值 | 類型 |
|---|---|---|
| OPENAI_API_KEY | 你建立的完整 API key | Secret，必要 |

公開版的 Agentic RAG 解讀（gpt-4o-mini 與 text-embedding-3-small）和籤卡生成（gpt-image-2）共用 US$9.20 的一次性網站額度，按先前取得的 US$46 額度計算。每次通過檢查的請求在 D1 預留 US$0.03（整次解讀，含最多兩輪檢索、兩次評估、一次查詢改寫與一次生成）或 US$0.08（籤卡）。沿用原有 ai_budget 資料列，累計已預留額度不會因部署而歸零。預留以保守估算計算，與 OpenAI 實際扣款有別，呼叫失敗時也不退回，額度不會自動重置。若 D1 暫時無法確認餘額，網站會先停止 AI 呼叫。修改模型或圖像品質前，請重新核對預估成本。

此聊天的 Sites 連接器支援更新伺服器 secret 並重新部署。若找不到手動設定入口，可使用 OpenAI Developers 外掛的 API 入門流程；該外掛目前僅已建議安裝，尚未確認連接。連接後才能確認其安全建立金鑰流程與可用權限。不要為了設定而把 secret 貼入聊天。

程式對 chat completions 設定 store: false，且不把訪客問題寫入 app 儲存空間或記錄。這不表示 OpenAI 或託管供應商保證零保留；仍適用供應商資料政策。下載的紀念卡只包含公開籤文、英文初譯和文化摘要，不包含個人問題或個人化生成結果。

錯誤排查：401 通常需檢查金鑰；429 需檢查額度、計費與速率限制；模型不存在或無權限時，確認專案允許的模型。金鑰外洩時撤銷舊 key，建立新 key，再更新 secret 並重新部署。

官方參考：

- https://developers.openai.com/api/docs/quickstart
- https://help.openai.com/en/articles/4936850-where-do-i-find-my-openai-api-key
- https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety
- https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform
- https://platform.openai.com/docs/guides/your-data

2026-12 更新：公開介面已停用付費 AI 插畫籤卡，改為瀏覽器 Canvas 合成，不呼叫 OpenAI。/api/card-art 保留在程式中，但除非部署環境設定 CARD_ART_ENABLED=true，否則回傳 410。/api/interpret 另加每位使用者的重複請求與頻率限制（記憶體內、不寫入 D1），額度管理機制與既有 ai_budget 資料列不變。
