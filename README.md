# 待辦與習慣

個人用的 Todo（可分類）+ 習慣追蹤 + 日曆（月／週／日／清單）+ 課表，部署在 Cloudflare 免費方案。

| 層 | 技術 |
|---|---|
| 前端 | React 19 · Vite · Tailwind CSS v4 · TanStack Query · FullCalendar 6 · date-fns |
| 後端 | Cloudflare Workers · Hono · Zod |
| 資料庫 | Cloudflare D1（SQLite）· Drizzle ORM |
| 登入 | 自己做的 email + 密碼帳號（PBKDF2 雜湊、cookie 登入 30 天） |
| 測試 | Vitest · GitHub Actions |
| 部署 | Cloudflare Workers Builds（push 到 `main` 自動部署） |

## 專案結構

```
src/            前端（React）
  views/        今天、日曆、習慣、課表、分類頁
  components/   對話框、任務列等元件
  lib/          API client、React Query hooks
worker/         後端（Hono API，跑在 Workers）
  db/schema.ts  資料表定義 ← 改資料表從這裡改
  routes/       /api/auth、tasks、habits、courses、categories、settings、notifications、location
  reminders.ts  每日通知：排程每分鐘檢查誰的時段到了；webpush.ts 負責加密和送出
  session.ts    登入狀態（cookie）；password.ts 是密碼雜湊
shared/         前後端共用：型別、Zod 驗證、習慣連續天數、課表衝堂和週次計算
tests/          單元測試和 API 測試
drizzle/        資料庫 migration（自動產生，不要手改）
```

前端與 API 部署在同一個 Worker：`/api/*` 交給 Hono，其餘路徑回傳前端靜態檔。

## 本機開發

```bash
pnpm install
pnpm db:migrate:local   # 第一次：建立本機資料庫
pnpm dev                # http://localhost:5173
```

本機資料庫一開始沒有帳號，第一次打開先註冊一個（只存在本機）。

### 測試

`pnpm test` 會跑 `tests/` 裡的全部測試。API 測試每次都用記憶體裡的空資料庫，不會動到本機或線上的資料。
`pnpm test:e2e` 會先建置，再用電腦上的 Chrome 實際操作手機版和電腦版（`e2e/`），主要是以前壞過的地方；資料庫也是暫存的。
推到 `main` 或開 PR 時，GitHub Actions 會跑型別檢查、建置、測試、畫面測試和 migration 檢查（`.github/workflows/ci.yml`）。CI 只做檢查，不負責部署，也不會擋住部署（見下面的「平常更新」）。

### 修改資料表

1. 編輯 `worker/db/schema.ts`
2. `pnpm db:generate` 產生新的 migration
3. `pnpm db:migrate:local` 套用到本機測試
4. push 到 `main` **之前**先跑 `pnpm db:migrate:remote`：push 完就會自動部署，線上資料庫要先有新的欄位

## 部署到 Cloudflare

### 平常更新

push 到 `main` 就好，Cloudflare 會自動建置並部署，大約一分鐘。
結果看 GitHub 上那個 commit 的 `Workers Builds: todolist` 檢查，或 Cloudflare 後台這個 Worker 的 Builds。

自動部署和 GitHub Actions 是分開跑的，測試沒過也可能已經部署上線，所以 push 前先在本機跑 `pnpm test` 和 `pnpm test:e2e`（後者會順便建置）。

### 第一次部署

```bash
# 1. 登入
pnpm exec wrangler login

# 2. 建立 D1 資料庫，把輸出的 database_id 貼到 wrangler.jsonc
pnpm exec wrangler d1 create todolist-db

# 3. 在線上資料庫建立資料表
pnpm db:migrate:remote

# 4. 部署（注意要加 run，`pnpm deploy` 是 pnpm 內建的另一個指令）
pnpm run deploy
```

部署後網址會是 `https://todolist.<你的子網域>.workers.dev`。

要讓之後 push 自動部署，到 Cloudflare 後台這個 Worker 的 Settings → Builds 連接 GitHub repo。

### 建立自己的帳號

**部署完馬上打開網址註冊**：還沒有任何帳號時，誰先註冊誰就是第一個帳號，加帳號功能之前的舊資料也會歸給它。

有了第一個帳號之後就不再開放註冊。要讓別人也能註冊，把 `wrangler.jsonc` 的 `ALLOW_SIGNUP` 改成 `"true"` 再部署一次；每個帳號只看得到自己的資料。

### 每日通知

每天在設定的時段，通知今天還沒做完的任務、課程、逾期的任務和習慣（都沒有就不通知）。

第一次要先設定推播金鑰，只做一次；換掉金鑰的話，每台裝置都要重新開啟通知：

```bash
pnpm db:migrate:remote                                    # 線上資料庫要有 push_subscriptions 這張表
pnpm --silent vapid | pnpm exec wrangler secret put VAPID_KEY
```

部署後打開左下角的頭像（手機在下方欄「分類」的最下面）→ 設定 → 通知 → 開啟「在這台裝置接收通知」，可以按「傳送測試通知」確認。手機和電腦各自開啟，時段是共用的。

本機測試：在 `.dev.vars` 加一行 `VAPID_KEY='<pnpm --silent vapid 印出來的內容>'`，`pnpm dev` 之後打開 `http://localhost:5173/cdn-cgi/handler/scheduled` 就會馬上跑一次排程。

### 加到手機主畫面

用手機瀏覽器打開網址 → 分享 → 加入主畫面，就會像 App 一樣全螢幕開啟。

## 免費額度（自己用遠遠用不完）

- Workers：每天 10 萬次請求
- D1：5 GB 儲存、每天 500 萬列讀取 / 10 萬列寫入

（額度以 Cloudflare 官網為準）

## 常用指令

| 指令 | 說明 |
|---|---|
| `pnpm dev` | 本機開發 |
| `pnpm typecheck` | 型別檢查 |
| `pnpm test` | 跑測試 |
| `pnpm test:e2e` | 建置並跑畫面測試（要裝 Chrome） |
| `pnpm build` | 建置 |
| `pnpm run deploy` | 手動建置並部署（平常 push 到 `main` 就會自動部署） |
| `pnpm db:generate` | 依 schema 產生 migration |
| `pnpm db:migrate:local` / `:remote` | 套用 migration |
| `pnpm vapid` | 產生推播金鑰（見「每日通知」） |
| `pnpm cf-typegen` | 改了 `wrangler.jsonc` 後重新產生 `Env` 型別 |
